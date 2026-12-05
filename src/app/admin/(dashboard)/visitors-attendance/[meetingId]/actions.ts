"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { Prisma } from "@/generated/prisma/client";
import type { AttendanceStatus } from "@/generated/prisma/client";
import { findOrCreateVisitorProfile, normalizePhone } from "@/lib/visitors/manage";

/** Spec: "Allow authorised manual corrections with administrator identity, timestamp, old/new status, and reason." */
export async function correctVisitorAttendance(
  visitorAttendanceId: string,
  _prevState: { error?: string; success?: boolean } | undefined,
  formData: FormData,
) {
  const statusRaw = formData.get("status");
  const reason = formData.get("reason");

  if (statusRaw !== "PRESENT" && statusRaw !== "ABSENT") return { error: "Select a status.", success: false };
  if (typeof reason !== "string" || !reason.trim()) return { error: "A reason is required to correct attendance.", success: false };

  const status: AttendanceStatus = statusRaw;

  const existing = await db.visitorAttendance.findUnique({ where: { id: visitorAttendanceId } });
  if (!existing) return { error: "Visitor attendance record not found.", success: false };

  const session = await requireAdminSession();
  await requireChapterAccess(existing.chapterId, "attendance:manage");

  await db.visitorAttendance.update({
    where: { id: visitorAttendanceId },
    data: {
      status,
      correctedByUserId: session.user.id,
      correctionReason: reason.trim(),
      correctedAt: new Date(),
    },
  });

  await logActivity({
    userId: session.user.id,
    action: "visitor_attendance.corrected",
    entity: "VisitorAttendance",
    entityId: visitorAttendanceId,
    metadata: { from: existing.status, to: status, reason: reason.trim() },
  });

  revalidatePath(`/admin/visitors-attendance/${existing.meetingId}`);
  return { error: undefined, success: true };
}

// ---------------------------------------------------------------------------
// Manual attendance entry (2026-12-05) — for when the software failed at a meeting and attendance
// was written on paper and entered later (past or present meeting, no visitor login). Reuses the
// public check-in's helper (findOrCreateVisitorProfile — dedupe by normalised phone) and its
// find-then-create pattern on (meetingId, visitorProfileId), so duplicates and profile history stay
// consistent. The visitor-check-in window / "check-in open" gates are deliberately NOT applied.
// ---------------------------------------------------------------------------

export type ManualCandidate = {
  kind: "profile" | "registered";
  id: string;
  name: string;
  phone: string;
  email: string | null;
  company: string | null;
  category: string | null;
  referringMemberId: string | null;
  /** Already marked for this meeting — can't be added twice. */
  alreadyRecorded: boolean;
};

/**
 * Existing visitors an admin can pick: people who registered for THIS meeting (Visitor rows) plus visitor
 * profiles that have attended a meeting in THIS chapter. Other chapters' visitors are never listed
 * (a Chapter Admin shouldn't see them); a brand-new entry dedupes by phone anyway.
 */
export async function searchManualEntryCandidates(meetingId: string, query: string): Promise<ManualCandidate[]> {
  const meeting = await db.meeting.findUnique({ where: { id: meetingId }, select: { id: true, chapterId: true } });
  if (!meeting) return [];
  await requireChapterAccess(meeting.chapterId, "attendance:manage");

  const q = query.trim().slice(0, 80);
  const [registered, profiles, recorded] = await Promise.all([
    db.visitor.findMany({
      where: {
        meetingId,
        ...(q
          ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { company: { contains: q, mode: "insensitive" } }] }
          : {}),
      },
      select: { id: true, name: true, phone: true, email: true, company: true, referringMemberId: true, category: { select: { name: true } } },
      orderBy: { name: "asc" },
      take: 30,
    }),
    q
      ? db.visitorProfile.findMany({
          where: {
            attendances: { some: { chapterId: meeting.chapterId } },
            OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/\D/g, "") || "\u0000" } }, { companyName: { contains: q, mode: "insensitive" } }],
          },
          select: { id: true, name: true, phone: true, email: true, companyName: true, businessCategory: true },
          orderBy: { name: "asc" },
          take: 20,
        })
      : Promise.resolve([]),
    db.visitorAttendance.findMany({ where: { meetingId }, select: { visitorProfile: { select: { id: true, phone: true } } } }),
  ]);

  const recordedIds = new Set(recorded.map((r) => r.visitorProfile.id));
  const recordedPhones = new Set(recorded.map((r) => r.visitorProfile.phone));

  const fromRegistered: ManualCandidate[] = registered.map((v) => ({
    kind: "registered",
    id: v.id,
    name: v.name,
    phone: v.phone,
    email: v.email,
    company: v.company,
    category: v.category.name,
    referringMemberId: v.referringMemberId,
    alreadyRecorded: recordedPhones.has(normalizePhone(v.phone)),
  }));
  const registeredPhones = new Set(registered.map((v) => normalizePhone(v.phone)));
  const fromProfiles: ManualCandidate[] = profiles
    .filter((p) => !registeredPhones.has(p.phone)) // already listed above as a registered visitor
    .map((p) => ({
      kind: "profile",
      id: p.id,
      name: p.name,
      phone: p.phone,
      email: p.email,
      company: p.companyName,
      category: p.businessCategory,
      referringMemberId: null,
      alreadyRecorded: recordedIds.has(p.id),
    }));
  return [...fromRegistered, ...fromProfiles];
}

export type ManualEntryState = { error?: string; success?: string };

const optionalText = z.string().trim().max(300).optional().transform((v) => v || undefined);

const manualSchema = z.object({
  visitorProfileId: optionalText,
  registeredVisitorId: optionalText,
  name: optionalText,
  phone: optionalText,
  email: optionalText,
  companyName: optionalText,
  businessCategory: optionalText,
  source: z.enum(["INVITED_BY_MEMBER", "INSTAGRAM", "FACEBOOK", "YOUTUBE", "GOOGLE_SEARCH", "WHATSAPP", "REFERRAL", "OTHER"]),
  invitingMemberId: optionalText,
  sourceDetails: optionalText,
});

/** Admin marks a visitor PRESENT for a meeting without them logging in. attendance:manage, chapter-scoped, audit-logged. */
export async function addManualVisitorAttendance(
  meetingId: string,
  _prev: ManualEntryState | undefined,
  formData: FormData,
): Promise<ManualEntryState> {
  const parsed = manualSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const input = parsed.data;

  const meeting = await db.meeting.findUnique({ where: { id: meetingId }, select: { id: true, chapterId: true, startsAt: true, title: true } });
  if (!meeting) return { error: "Meeting not found." };
  const session = await requireAdminSession();
  await requireChapterAccess(meeting.chapterId, "attendance:manage");

  // Who is being marked present: an existing profile, a visitor who registered for this meeting, or someone new.
  let person: { name: string; phone: string; email?: string; companyName?: string; businessCategory?: string };
  let existingProfileId: string | undefined;
  let registeredVisitorId: string | undefined;

  if (input.visitorProfileId) {
    const profile = await db.visitorProfile.findFirst({
      where: { id: input.visitorProfileId, attendances: { some: { chapterId: meeting.chapterId } } },
    });
    if (!profile) return { error: "That visitor profile wasn't found." };
    existingProfileId = profile.id;
    person = { name: profile.name, phone: profile.phone };
  } else if (input.registeredVisitorId) {
    const visitor = await db.visitor.findFirst({
      where: { id: input.registeredVisitorId, meetingId: meeting.id },
      include: { category: { select: { name: true } } },
    });
    if (!visitor) return { error: "That registered visitor wasn't found for this meeting." };
    registeredVisitorId = visitor.id;
    person = {
      name: visitor.name,
      phone: visitor.phone,
      email: visitor.email || undefined,
      companyName: visitor.company || undefined,
      businessCategory: visitor.category.name,
    };
  } else {
    if (!input.name) return { error: "Enter the visitor's name." };
    if (!input.phone || input.phone.replace(/\D/g, "").length < 10) return { error: "Enter a valid 10-digit mobile number." };
    if (input.email && !z.string().email().safeParse(input.email).success) return { error: "Enter a valid email address, or leave it blank." };
    person = { name: input.name, phone: input.phone, email: input.email, companyName: input.companyName, businessCategory: input.businessCategory };
  }

  // Source — same rules as the public check-in, except "Other" needs no typed details (paper sheets rarely have them).
  let source = input.source;
  if (input.invitingMemberId) source = "INVITED_BY_MEMBER";
  if (source === "INVITED_BY_MEMBER") {
    if (!input.invitingMemberId) return { error: "Select the member who invited the visitor." };
    const inviter = await db.member.findFirst({ where: { id: input.invitingMemberId, chapterId: meeting.chapterId }, select: { id: true } });
    if (!inviter) return { error: "That member isn't in this chapter." };
  }
  const sourceDetails = source === "OTHER" ? input.sourceDetails ?? "Entered manually (source not recorded)" : undefined;

  let outcome: { attendanceId: string; name: string; newProfile: boolean; bumpedRegistration: boolean };
  try {
    const result = await db.$transaction(async (tx) => {
      let profile = existingProfileId ? await tx.visitorProfile.findUniqueOrThrow({ where: { id: existingProfileId } }) : null;
      let newProfile = false;
      if (!profile) {
        const before = await tx.visitorProfile.findFirst({ where: { phone: normalizePhone(person.phone) }, select: { id: true } });
        profile = await findOrCreateVisitorProfile(tx, person);
        newProfile = !before;
      }

      // Find-then-create (never create-then-catch inside the transaction — see ARCHITECTURE.md, Phase 23).
      const existing = await tx.visitorAttendance.findUnique({
        where: { meetingId_visitorProfileId: { meetingId: meeting.id, visitorProfileId: profile.id } },
        select: { id: true },
      });
      if (existing) return { duplicateOf: profile.name } as const;

      const attendance = await tx.visitorAttendance.create({
        data: {
          visitorProfileId: profile.id,
          meetingId: meeting.id,
          chapterId: meeting.chapterId,
          source,
          sourceDetails,
          invitingMemberId: source === "INVITED_BY_MEMBER" ? input.invitingMemberId : undefined,
          status: "PRESENT",
          // The meeting's own start time — a paper entry made days later shouldn't claim to have checked in "now".
          checkedInAt: meeting.startsAt,
          manualEntryByUserId: session.user.id,
          manualEntryAt: new Date(),
        },
        select: { id: true },
      });

      // A registered visitor who actually turned up moves REGISTERED → ATTENDED (never downgrades a later status).
      let bumpedRegistration = false;
      if (registeredVisitorId) {
        const res = await tx.visitor.updateMany({ where: { id: registeredVisitorId, status: "REGISTERED" }, data: { status: "ATTENDED" } });
        bumpedRegistration = res.count > 0;
      }
      return { attendanceId: attendance.id, name: profile.name, newProfile, bumpedRegistration } as const;
    });
    if ("duplicateOf" in result) return { error: `${result.duplicateOf} is already marked for this meeting.` };
    outcome = result;
  } catch (err) {
    // Two admins submitting the same visitor at once — the DB unique constraint caught it.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: "That visitor is already marked for this meeting." };
    throw err;
  }

  await logActivity({
    userId: session.user.id,
    action: "visitor_attendance.manual_entry",
    entity: "VisitorAttendance",
    entityId: outcome.attendanceId,
    metadata: { meetingId: meeting.id, visitor: outcome.name, source, newProfile: outcome.newProfile },
  });
  if (outcome.bumpedRegistration && registeredVisitorId) {
    await logActivity({
      userId: session.user.id,
      action: "visitor.status_changed",
      entity: "Visitor",
      entityId: registeredVisitorId,
      metadata: { status: "ATTENDED", reason: "Manual attendance entry" },
    });
    revalidatePath("/admin/visitors");
  }

  revalidatePath(`/admin/visitors-attendance/${meeting.id}`);
  revalidatePath("/admin/visitors-attendance");
  revalidatePath("/admin/visitors-attendance/profiles");
  return { success: `${outcome.name} marked present.` };
}
