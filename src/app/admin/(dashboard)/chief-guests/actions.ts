"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";

const optionalText = () => z.string().optional().transform((v) => v || undefined);

const guestSchema = z.object({
  name: z.string().min(1, "Name is required"),
  photoUrl: optionalText(),
  company: z.string().min(1, "Company / organisation is required"),
  designation: optionalText(),
  description: optionalText(),
  chapterId: optionalText(),
  visitedAt: optionalText(),
  displayOrder: z.coerce.number().int().optional().or(z.literal("")),
  referredByMemberId: optionalText(),
});

const BAD_REFERRER = "That referring member couldn't be found (or isn't an active member). Pick again from the list.";

/** The referrer must be a real, ACTIVE member — or, when editing, the member already saved on this guest. */
async function referrerIsValid(memberId: string | undefined, currentReferrerId?: string | null) {
  if (!memberId) return true;
  if (memberId === currentReferrerId) return true;
  return (await db.member.count({ where: { id: memberId, status: "ACTIVE" } })) > 0;
}

function revalidateChiefGuests() {
  revalidatePath("/admin/chief-guests");
  revalidatePath("/");
  // /chief-guest has its own 1-hour cache — without this a new photo or "Referred by" tag shows late there.
  revalidatePath("/chief-guest");
}

export async function createChiefGuest(_prevState: { error?: string } | undefined, formData: FormData) {
  await requirePermission("chief_guests:manage");

  const parsed = guestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const { visitedAt, displayOrder, chapterId, referredByMemberId, ...rest } = parsed.data;
  if (!(await referrerIsValid(referredByMemberId))) return { error: BAD_REFERRER };

  const guest = await db.chiefGuest.create({
    data: {
      ...rest,
      chapterId: chapterId ?? undefined,
      referredByMemberId: referredByMemberId ?? undefined,
      visitedAt: visitedAt ? new Date(visitedAt) : undefined,
      displayOrder: displayOrder === "" || displayOrder === undefined ? undefined : displayOrder,
    },
  });

  await logActivity({
    action: "chief_guest.created",
    entity: "ChiefGuest",
    entityId: guest.id,
    metadata: { referredByMemberId: referredByMemberId ?? null },
  });
  revalidateChiefGuests();
  return { error: undefined };
}

const updateSchema = guestSchema.extend({
  guestId: z.string(),
  isPublished: z.string().optional(),
});

export async function updateChiefGuest(_prevState: { error?: string } | undefined, formData: FormData) {
  await requirePermission("chief_guests:manage");

  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const { guestId, visitedAt, displayOrder, chapterId, isPublished, referredByMemberId, ...rest } = parsed.data;

  const before = await db.chiefGuest.findUnique({ where: { id: guestId }, select: { referredByMemberId: true } });
  if (!before) return { error: "Chief Guest not found (it may have been deleted)." };
  if (!(await referrerIsValid(referredByMemberId, before.referredByMemberId))) return { error: BAD_REFERRER };

  await db.chiefGuest.update({
    where: { id: guestId },
    data: {
      ...rest,
      chapterId: chapterId ?? null,
      referredByMemberId: referredByMemberId ?? null,
      visitedAt: visitedAt ? new Date(visitedAt) : null,
      displayOrder: displayOrder === "" || displayOrder === undefined ? null : displayOrder,
      isPublished: isPublished === "on",
    },
  });

  await logActivity({
    action: "chief_guest.updated",
    entity: "ChiefGuest",
    entityId: guestId,
    metadata: { referredByMemberId: referredByMemberId ?? null, previousReferredByMemberId: before.referredByMemberId },
  });
  revalidateChiefGuests();
  return { error: undefined };
}

const quickCreateSchema = z.object({
  chapterId: z.string().min(1),
  name: z.string().min(1, "Name is required"),
  company: z.string().min(1, "Company / organisation is required"),
  designation: optionalText(),
});

/**
 * Lightweight create used from the Meetings admin page's Chief Guest picker
 * (client correction, 2026-09-15) — name/company/designation only, no
 * photo/description/display-order. Same `chief_guests:manage` gate as the
 * full form; a Chief Guest added here can still be filled out further at
 * /admin/chief-guests afterward.
 */
export async function createChiefGuestQuick(
  _prevState: { error?: string; chiefGuest?: { id: string; name: string } } | undefined,
  formData: FormData,
) {
  await requirePermission("chief_guests:manage");

  const parsed = quickCreateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const guest = await db.chiefGuest.create({ data: parsed.data });

  await logActivity({ action: "chief_guest.created", entity: "ChiefGuest", entityId: guest.id });
  revalidateChiefGuests();
  revalidatePath("/admin/meetings");
  revalidatePath("/admin/meetings/[id]", "page");
  return { error: undefined, chiefGuest: { id: guest.id, name: guest.name } };
}

export async function deleteChiefGuest(guestId: string) {
  await requirePermission("chief_guests:manage");
  await db.chiefGuest.delete({ where: { id: guestId } });
  await logActivity({ action: "chief_guest.deleted", entity: "ChiefGuest", entityId: guestId });
  revalidateChiefGuests();
}
