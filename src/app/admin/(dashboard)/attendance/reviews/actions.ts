"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { decideAbsenceReview } from "@/lib/attendance/absences";

export type DecideState = { error?: string };

const MIN_REASON_LENGTH = 5;
/** Filters the page was showing — kept on the redirect so the admin lands back on the same view. */
const KEPT_PARAMS = ["chapterId", "status", "from", "to", "min"];

/**
 * Phase 39 — an admin's decision on a 3-absences-in-a-row review. Courtesy
 * needs attendance:manage for the member's chapter; removing the member
 * needs members:manage (same gate as changing a member's status).
 */
export async function decideReview(_prev: DecideState | undefined, formData: FormData): Promise<DecideState> {
  const reviewId = String(formData.get("reviewId") ?? "");
  const kind = formData.get("kind");
  const note = String(formData.get("note") ?? "").trim();
  if (kind !== "courtesy" && kind !== "remove") return { error: "Choose a decision." };
  if (note.length < MIN_REASON_LENGTH) {
    return { error: kind === "courtesy" ? "Say why courtesy is being extended (e.g. the medical reason) — at least a few words." : "Add a reason for removing the member — at least a few words." };
  }
  if (note.length > 1000) return { error: "Keep the reason under 1000 characters." };

  const review = await db.absenceReview.findUnique({
    where: { id: reviewId },
    select: { status: true, lastAbsentMeetingAt: true, member: { select: { chapterId: true } } },
  });
  if (!review) return { error: "Review not found." };
  if (review.status !== "OPEN") return { error: "This review has already been decided." };

  await requireChapterAccess(review.member.chapterId, kind === "remove" ? "members:manage" : "attendance:manage");
  const session = await requireAdminSession();

  if (kind === "courtesy") {
    const raw = String(formData.get("excusedUntil") ?? "");
    const chosen = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999+05:30`) : new Date();
    if (Number.isNaN(chosen.getTime())) return { error: "Choose a valid date." };
    // Courtesy must at least cover the absences under review, or the
    // review would simply reopen at the next check.
    const excusedUntil = chosen < review.lastAbsentMeetingAt ? review.lastAbsentMeetingAt : chosen;
    await decideAbsenceReview(reviewId, session.user.id, { kind, note, excusedUntil });
  } else {
    await decideAbsenceReview(reviewId, session.user.id, { kind, note });
    revalidatePath("/admin/members");
    revalidatePath("/members");
    revalidatePath("/members/[slug]", "page");
    revalidatePath("/chapters/[slug]", "page");
    revalidatePath("/");
    revalidatePath("/apply");
  }

  revalidatePath("/admin/attendance/reviews");
  // The decided row stays on the page under its new status; confirm on the page itself.
  const back = new URLSearchParams(String(formData.get("returnQuery") ?? ""));
  const next = new URLSearchParams();
  for (const key of KEPT_PARAMS) {
    const value = back.get(key);
    if (value) next.set(key, value);
  }
  // The decided review has left "Needs attention"; show it where it now lives rather than making it vanish.
  if (next.get("status") === "open") next.delete("status");
  next.set("decided", reviewId);
  redirect(`/admin/attendance/reviews?${next.toString()}`);
}
