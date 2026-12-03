"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { convertApplication, CONVERSION_REVALIDATE_PATHS } from "@/lib/applications/convert";
import { notifyApplicationStatusChanged } from "@/lib/notifications";
import { addAdminRemark } from "@/lib/remarks";
import type { $Enums } from "@/generated/prisma/client";

function revalidateApplicationPaths(id: string) {
  revalidatePath("/admin/applications");
  revalidatePath(`/admin/applications/${id}`);
}

export type StatusChangeResult = {
  error?: string;
  /** Set when marking PAID created (or found) the member. */
  converted?: { memberId: string; memberName: string; companyName: string; created: boolean };
};

/**
 * Changing the status. Marking an application PAID also creates the member and
 * company from everything the applicant submitted (convertApplication) — in one
 * transaction with the status change, so if the conversion can't happen (no
 * chapter assigned, category slot taken, member email already in use) the
 * status stays as it was and the admin gets the reason. Marking PAID again on
 * an application that already has its member just keeps it PAID.
 */
export async function updateApplicationStatus(applicationId: string, status: $Enums.ApplicationStatus): Promise<StatusChangeResult> {
  const session = await requirePermission("applications:manage");

  let converted: StatusChangeResult["converted"];
  if (status === "PAID") {
    const result = await convertApplication({ applicationId, userId: session.user.id, checkDuplicateEmail: true });
    if (!result.ok) return { error: result.error };
    converted = { memberId: result.memberId, memberName: result.memberName, companyName: result.companyName, created: !result.alreadyConverted };
    // convertApplication already set PAID when it created the member; make sure an already-converted one is PAID too.
    if (result.alreadyConverted) await db.membershipApplication.update({ where: { id: applicationId }, data: { status: "PAID" } });
  } else {
    await db.membershipApplication.update({ where: { id: applicationId }, data: { status } });
  }
  const application = await db.membershipApplication.findUniqueOrThrow({ where: { id: applicationId } });

  await logActivity({
    userId: session.user.id,
    action: "application.status_changed",
    entity: "MembershipApplication",
    entityId: applicationId,
    metadata: { status, ...(converted?.created ? { memberId: converted.memberId } : {}) },
  });

  // Backlog #35 — the status change above is already committed; a failed
  // notification email must not turn a successful status update into a 500
  // for the admin.
  try {
    await notifyApplicationStatusChanged({
      applicantName: application.name,
      applicantEmail: application.email,
      status: application.status,
    });
  } catch (error) {
    console.error("notifyApplicationStatusChanged failed (status change still saved):", error);
  }

  revalidateApplicationPaths(applicationId);
  if (converted?.created) {
    for (const path of CONVERSION_REVALIDATE_PATHS) revalidatePath(path);
    revalidatePath("/chapters/[slug]", "page");
  }
  return { converted };
}

const notesSchema = z.object({ applicationId: z.string(), notes: z.string().optional() });

export async function updateApplicationNotes(_prevState: { error?: string } | undefined, formData: FormData) {
  const session = await requirePermission("applications:manage");

  const parsed = notesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid input." };

  await db.membershipApplication.update({
    where: { id: parsed.data.applicationId },
    data: { notes: parsed.data.notes || null },
  });

  await logActivity({
    userId: session.user.id,
    action: "application.notes_updated",
    entity: "MembershipApplication",
    entityId: parsed.data.applicationId,
  });

  revalidateApplicationPaths(parsed.data.applicationId);
  return { error: undefined };
}

const reassignSchema = z.object({ applicationId: z.string(), chapterId: z.string().min(1, "Select a chapter") });

/** Brief §16 — admin assigns a waitlisted applicant to a chapter (possibly DRAFT/internal) once one opens up. */
export async function reassignApplicationChapter(_prevState: { error?: string } | undefined, formData: FormData) {
  const session = await requirePermission("applications:manage");

  const parsed = reassignSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  await db.membershipApplication.update({
    where: { id: parsed.data.applicationId },
    data: { chapterId: parsed.data.chapterId, status: "UNDER_REVIEW" },
  });

  await logActivity({
    userId: session.user.id,
    action: "application.chapter_assigned",
    entity: "MembershipApplication",
    entityId: parsed.data.applicationId,
    metadata: { chapterId: parsed.data.chapterId },
  });

  revalidateApplicationPaths(parsed.data.applicationId);
  return { error: undefined };
}

const applicationRemarkSchema = z.object({
  applicationId: z.string().min(1),
  body: z.string().trim().min(1, "Write a remark first.").max(2000, "Keep remarks under 2000 characters."),
});

/**
 * 2026-10-26 — admin-only approval remark on an application. Attached to the
 * member too once the application has been converted, so it follows them.
 */
export async function addApplicationRemark(_prevState: { error?: string; success?: boolean } | undefined, formData: FormData) {
  const session = await requirePermission("applications:manage");

  const parsed = applicationRemarkSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input.", success: false };

  const application = await db.membershipApplication.findUnique({
    where: { id: parsed.data.applicationId },
    select: { id: true, convertedMemberId: true },
  });
  if (!application) return { error: "Application not found.", success: false };

  await addAdminRemark({
    userId: session.user.id,
    context: "MEMBERSHIP_APPROVAL",
    body: parsed.data.body,
    applicationId: application.id,
    memberId: application.convertedMemberId,
  });

  revalidateApplicationPaths(application.id);
  if (application.convertedMemberId) revalidatePath(`/admin/members/${application.convertedMemberId}`);
  return { error: undefined, success: true };
}

const convertSchema = z.object({ applicationId: z.string(), remarks: z.string().max(2000, "Keep remarks under 2000 characters.").optional() });

/**
 * Brief §17 step 7 — creates the Member (and its Company) from an application.
 * As of 2026-12-04 this also happens automatically when the status is set to
 * PAID (updateApplicationStatus); this explicit button remains for adding
 * approval remarks and as a manual fallback. The shared logic lives in
 * src/lib/applications/convert.ts — company matched by GST, then by name
 * (backlog #12), blanks filled, never overwritten.
 *
 * Returns `{error}` instead of throwing (backlog #11) — a raw throw from a
 * plain `<form action={fn.bind(null, id)}>` has no error-state channel back
 * to the page, so it surfaces as Next's generic route error boundary
 * instead of an inline message. `SLOT_TAKEN_ERROR` in particular is a real,
 * expected outcome here (another application could win the same
 * chapter+category race first), not an exceptional failure.
 */
export async function convertApplicationToMember(_prevState: { error?: string } | undefined, formData: FormData) {
  const session = await requirePermission("applications:manage");

  const parsed = convertSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { applicationId } = parsed.data;

  const existing = await db.membershipApplication.findUnique({ where: { id: applicationId }, select: { convertedMemberId: true } });
  if (existing?.convertedMemberId) return { error: "This application has already been converted." };

  const result = await convertApplication({ applicationId, userId: session.user.id, remarks: parsed.data.remarks });
  if (!result.ok) return { error: result.error };

  revalidateApplicationPaths(applicationId);
  for (const path of CONVERSION_REVALIDATE_PATHS) revalidatePath(path);
  revalidatePath("/chapters/[slug]", "page");
  return { error: undefined };
}
