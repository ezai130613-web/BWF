"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getChapterScope, requireAdminSession } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { dbDateKey, formatDateKey, isDateKey, keyToDbDate } from "@/lib/payments/dates";
import { deleteStoredObject, isOwnStorageKey, storageKeyFromUrl } from "@/lib/storage";
import { findOverlappingLeave, storedCertificateKey } from "@/lib/medical-leave";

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

/**
 * `certificate`: undefined = leave the stored certificate alone, null = remove it, string = a NEW certificate's
 * storage key (the upload widget hands back a public URL; only the key is stored — the file is opened later via a
 * signed link, never a public URL).
 */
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

  let certificate: string | null | undefined;
  if (d.certificateUrl) {
    const key = storageKeyFromUrl(d.certificateUrl, "medicalCertificate");
    if (!key || !isOwnStorageKey(key, "medicalCertificate")) return { error: "Please upload the medical certificate again." } as const;
    certificate = key;
  } else if (formData.get("removeCertificate") === "on") {
    certificate = null;
  }
  return {
    fromKey: d.fromDate,
    toKey: d.toDate,
    certificate,
    data: {
      fromDate: keyToDbDate(d.fromDate),
      toDate: keyToDbDate(d.toDate),
      note: d.note || null,
      showInRoster: d.roster === "show",
      showInUnpaid: d.unpaid === "show",
    },
  } as const;
}

async function overlapError(memberId: string, fromKey: string, toKey: string, ignoreLeaveId?: string) {
  const clash = await findOverlappingLeave(memberId, fromKey, toKey, ignoreLeaveId);
  if (!clash) return null;
  return `This member already has medical leave from ${formatDateKey(dbDateKey(clash.fromDate))} to ${formatDateKey(dbDateKey(clash.toDate))} that overlaps these dates — edit that one instead.`;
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

  const clash = await overlapError(memberId, result.fromKey, result.toKey);
  if (clash) return { error: clash };

  const leave = await db.medicalLeave.create({
    data: { ...result.data, certificateUrl: result.certificate ?? null, memberId, createdByUserId: session.user.id },
  });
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

  const clash = await overlapError(existing.memberId, result.fromKey, result.toKey, leaveId);
  if (clash) return { error: clash };

  await db.medicalLeave.update({ where: { id: leaveId }, data: { ...result.data, ...(result.certificate !== undefined ? { certificateUrl: result.certificate } : {}) } });
  // The replaced / removed certificate file is no longer referenced anywhere — delete it from storage.
  const oldKey = storedCertificateKey(existing.certificateUrl);
  if (result.certificate !== undefined && oldKey && oldKey !== result.certificate) await deleteStoredObject(oldKey);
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
  const oldKey = storedCertificateKey(existing.certificateUrl);
  if (oldKey) await deleteStoredObject(oldKey);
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
