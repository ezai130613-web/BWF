"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getChapterScope, requireAdminSession } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { dbDateKey, isDateKey, keyToDbDate } from "@/lib/payments/dates";
import { isOwnStorageUrl } from "@/lib/storage";

/**
 * Medical leave (2026-12-04). Gated by roster:manage — Super/Central Admin for
 * every chapter, a Chapter Admin for their own chapter only (same scope as the
 * roster sheets this page affects). The two switches decide whether the member
 * appears on the roster sheet and on the Unpaid Members report during the leave
 * — see src/lib/medical-leave.ts.
 */

export type MedicalLeaveState = { error?: string; ok?: boolean } | undefined;

const choice = z.enum(["show", "hide"], "Choose both options before saving.");

const leaveSchema = z.object({
  fromDate: z.string().refine(isDateKey, "Enter the date the leave starts."),
  toDate: z.string().refine(isDateKey, "Enter the date the leave ends."),
  certificateUrl: z.string().trim().max(1000).optional(),
  note: z.string().trim().max(500).optional(),
  roster: choice,
  unpaid: choice,
});

function parseLeave(formData: FormData) {
  const parsed = leaveSchema.safeParse({
    fromDate: formData.get("fromDate"),
    toDate: formData.get("toDate"),
    certificateUrl: formData.get("certificateUrl") || undefined,
    note: formData.get("note") || undefined,
    roster: formData.get("roster") || undefined,
    unpaid: formData.get("unpaid") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." } as const;
  const d = parsed.data;
  if (d.toDate < d.fromDate) return { error: "The end date can't be before the start date." } as const;
  if (d.certificateUrl && !isOwnStorageUrl(d.certificateUrl, "medicalCertificate")) {
    return { error: "Please upload the medical certificate again." } as const;
  }
  return {
    data: {
      fromDate: keyToDbDate(d.fromDate),
      toDate: keyToDbDate(d.toDate),
      certificateUrl: d.certificateUrl || null,
      note: d.note || null,
      showInRoster: d.roster === "show",
      showInUnpaid: d.unpaid === "show",
    },
  } as const;
}

function refresh() {
  revalidatePath("/admin/medical-leave");
  revalidatePath("/admin/roster");
  revalidatePath("/admin/roster/[meetingId]", "page");
  revalidatePath("/admin/accounts/unpaid");
  revalidatePath("/admin/accounts/renewals");
}

export async function createMedicalLeave(_prev: MedicalLeaveState, formData: FormData): Promise<MedicalLeaveState> {
  const scope = await getChapterScope("roster:manage");
  const session = await requireAdminSession();

  const memberId = String(formData.get("memberId") ?? "");
  if (!memberId) return { error: "Select a member." };
  const member = await db.member.findUnique({ where: { id: memberId }, select: { id: true, name: true, chapterId: true, status: true } });
  if (!member || member.status !== "ACTIVE") return { error: "That member couldn't be found." };
  if (scope !== "ALL" && member.chapterId !== scope) return { error: "You can only set medical leave for members of your own chapter." };

  const result = parseLeave(formData);
  if ("error" in result) return { error: result.error };

  const leave = await db.medicalLeave.create({ data: { ...result.data, memberId, createdByUserId: session.user.id } });
  await logActivity({
    userId: session.user.id,
    action: "medical_leave.created",
    entity: "MedicalLeave",
    entityId: leave.id,
    metadata: {
      memberId,
      member: member.name,
      from: dbDateKey(leave.fromDate),
      to: dbDateKey(leave.toDate),
      showInRoster: leave.showInRoster,
      showInUnpaid: leave.showInUnpaid,
      certificate: Boolean(leave.certificateUrl),
    },
  });
  refresh();
  return { ok: true };
}

export async function updateMedicalLeave(leaveId: string, _prev: MedicalLeaveState, formData: FormData): Promise<MedicalLeaveState> {
  const scope = await getChapterScope("roster:manage");
  const session = await requireAdminSession();

  const existing = await db.medicalLeave.findUnique({ where: { id: leaveId }, include: { member: { select: { name: true, chapterId: true } } } });
  if (!existing) return { error: "That leave no longer exists." };
  if (scope !== "ALL" && existing.member.chapterId !== scope) return { error: "You can only change leave for members of your own chapter." };

  const result = parseLeave(formData);
  if ("error" in result) return { error: result.error };

  await db.medicalLeave.update({ where: { id: leaveId }, data: result.data });
  await logActivity({
    userId: session.user.id,
    action: "medical_leave.updated",
    entity: "MedicalLeave",
    entityId: leaveId,
    metadata: {
      memberId: existing.memberId,
      member: existing.member.name,
      before: { from: dbDateKey(existing.fromDate), to: dbDateKey(existing.toDate), showInRoster: existing.showInRoster, showInUnpaid: existing.showInUnpaid },
      after: { from: dbDateKey(result.data.fromDate), to: dbDateKey(result.data.toDate), showInRoster: result.data.showInRoster, showInUnpaid: result.data.showInUnpaid },
    },
  });
  refresh();
  return { ok: true };
}

export async function deleteMedicalLeave(leaveId: string): Promise<{ error?: string }> {
  const scope = await getChapterScope("roster:manage");
  const session = await requireAdminSession();

  const existing = await db.medicalLeave.findUnique({ where: { id: leaveId }, include: { member: { select: { name: true, chapterId: true } } } });
  if (!existing) return {};
  if (scope !== "ALL" && existing.member.chapterId !== scope) return { error: "You can only remove leave for members of your own chapter." };

  await db.medicalLeave.delete({ where: { id: leaveId } });
  await logActivity({
    userId: session.user.id,
    action: "medical_leave.deleted",
    entity: "MedicalLeave",
    entityId: leaveId,
    metadata: { memberId: existing.memberId, member: existing.member.name, from: dbDateKey(existing.fromDate), to: dbDateKey(existing.toDate) },
  });
  refresh();
  return {};
}
