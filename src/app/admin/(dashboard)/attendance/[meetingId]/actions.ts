"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { closeMeetingAttendance } from "@/lib/attendance/manage";
import { evaluateChapterAbsences } from "@/lib/attendance/absences";
import { computeMemberScore } from "@/lib/points/score";
import type { AttendanceStatus } from "@/generated/prisma/client";

async function getMeetingOrThrow(meetingId: string) {
  const meeting = await db.meeting.findUnique({ where: { id: meetingId } });
  if (!meeting) throw new Error("Meeting not found.");
  return meeting;
}

/**
 * Spec: "Authorised admins may correct attendance with a mandatory reason and audit log recording who changed what and when."
 *
 * Points follow automatically: a member's "Meetings Attended" points are not
 * stored anywhere — they are counted from the Attendance rows (status PRESENT)
 * every time the leaderboard / member points / mobile API is read
 * (src/lib/points/score.ts). Changing the row here therefore awards (Absent →
 * Present) or removes (Present → Absent) the points per the current Points
 * Configuration, and re-saving the same status changes nothing (no double
 * counting). The before/after totals are recorded in the audit log.
 */
export async function correctAttendance(
  meetingId: string,
  memberId: string,
  _prevState: { error?: string; success?: boolean; message?: string } | undefined,
  formData: FormData,
) {
  const statusRaw = formData.get("status");
  const reason = formData.get("reason");

  if (statusRaw !== "PRESENT" && statusRaw !== "ABSENT") return { error: "Select a status.", success: false };
  if (typeof reason !== "string" || !reason.trim()) return { error: "A reason is required to correct attendance.", success: false };

  const status: AttendanceStatus = statusRaw;

  const meeting = await getMeetingOrThrow(meetingId);
  const session = await requireAdminSession();
  await requireChapterAccess(meeting.chapterId, "attendance:manage");

  const [existing, scoreBefore] = await Promise.all([
    db.attendance.findUnique({ where: { meetingId_memberId: { meetingId, memberId } } }),
    computeMemberScore(memberId),
  ]);

  const data = {
    status,
    correctedByUserId: session.user.id,
    correctionReason: reason.trim(),
    correctedAt: new Date(),
  };

  await db.attendance.upsert({
    where: { meetingId_memberId: { meetingId, memberId } },
    create: { meetingId, memberId, ...data },
    update: data,
  });

  // Points are computed live from the Attendance rows, so this is already the post-correction total.
  const scoreAfter = await computeMemberScore(memberId);
  const pointsChange = scoreAfter.total - scoreBefore.total;

  await logActivity({
    userId: session.user.id,
    action: "attendance.corrected",
    entity: "Attendance",
    entityId: `${meetingId}:${memberId}`,
    metadata: {
      from: existing?.status ?? "NOT_CHECKED_IN",
      to: status,
      reason: reason.trim(),
      pointsBefore: scoreBefore.total,
      pointsAfter: scoreAfter.total,
      pointsChange,
    },
  });

  // Phase 39 — a correction can end (or extend) an absence streak.
  after(() => evaluateChapterAbsences(meeting.chapterId));
  revalidatePath(`/admin/attendance/${meetingId}`);
  revalidatePath("/admin/attendance/members");
  revalidatePath("/admin/app-activity");
  revalidatePath(`/admin/app-activity/${memberId}`);
  revalidatePath("/member/points");
  const message =
    pointsChange === 0
      ? `Points unchanged (${scoreAfter.total}).`
      : `Points ${pointsChange > 0 ? "+" : ""}${pointsChange}: ${scoreBefore.total} → ${scoreAfter.total}.`;
  return { error: undefined, success: true, message };
}

/** Spec: "after closure, mark expected members without check-in Absent." */
export async function closeAttendance(meetingId: string) {
  const meeting = await getMeetingOrThrow(meetingId);
  const session = await requireAdminSession();
  await requireChapterAccess(meeting.chapterId, "attendance:manage");

  await closeMeetingAttendance(meetingId, session.user.id);
  // Phase 39 — absence warnings/reviews right away rather than at the next hourly run.
  after(() => evaluateChapterAbsences(meeting.chapterId));
  revalidatePath(`/admin/attendance/${meetingId}`);
}
