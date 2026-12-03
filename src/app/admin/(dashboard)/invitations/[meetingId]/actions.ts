"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { MAX_INVITATION_GUESTS } from "@/lib/invitations/poster";
import { isOwnStorageUrl } from "@/lib/storage";
import { encodeQrTarget } from "./qr-target";
import type { InvitationFormValues } from "./types";

const text = (max: number) => z.string().max(max).transform((v) => v.trim());

const valuesSchema = z.object({
  eyebrow: text(120),
  headline: text(200),
  guests: z
    .array(
      z.object({
        name: text(120),
        designation: text(120),
        organisation: text(160),
        organisationNote: text(120),
        photoUrl: text(1000),
      }),
    )
    .max(MAX_INVITATION_GUESTS),
  whyAttendText: text(300),
  dateLabel: text(80),
  timeLabel: text(80),
  venueLabel: text(160),
  addressLabel: text(200),
  websiteLabel: text(100),
  contactPhones: text(120),
  ctaText: text(60),
  feeLabel: text(40),
  feeNote: text(120),
  isComplimentary: z.boolean(),
  includeQr: z.boolean(),
  qrTarget: z.enum(["LOCATION", "REGISTRATION", "PAYMENT", "CUSTOM"]),
  customQrUrl: text(1000),
  customQrCaption: text(60),
  backgroundPhotoUrl: text(1000),
});

export type SaveInvitationResult = { error?: string };

/**
 * Upserts the invitation's own editable copy — never touches Meeting/ChiefGuest.
 * Expected problems are RETURNED as `{ error }` (a thrown message is replaced by a generic one in production).
 */
export async function saveInvitation(meetingId: string, input: InvitationFormValues): Promise<SaveInvitationResult> {
  const meeting = await db.meeting.findUnique({ where: { id: meetingId } });
  if (!meeting) return { error: "This meeting no longer exists." };
  const session = await requireAdminSession();
  await requireChapterAccess(meeting.chapterId, "invitations:manage");

  const parsed = valuesSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Some invitation fields are invalid — check them and try again." };
  const v = parsed.data;
  if (v.qrTarget === "CUSTOM") {
    // Whatever is stored must be an upload to our own bucket, whether or not the QR is switched on right now.
    if (v.customQrUrl && !isOwnStorageUrl(v.customQrUrl, "image")) {
      return { error: "The QR image must be uploaded with the Upload button (not a pasted link)." };
    }
    if (v.includeQr && !v.customQrUrl) return { error: "Upload your QR image, or choose another QR option." };
  }
  const data = {
    headingLine1: v.eyebrow,
    headingLine2: v.headline,
    guests: v.guests.filter((g) => g.name),
    whyAttendText: v.whyAttendText,
    dateLabel: v.dateLabel || null,
    timeLabel: v.timeLabel || null,
    venueLabel: v.venueLabel || null,
    addressLabel: v.addressLabel || null,
    websiteLabel: v.websiteLabel || null,
    contactPhones: v.contactPhones || null,
    ctaText: v.ctaText,
    feeLabel: v.feeLabel || null,
    feeNote: v.feeNote || null,
    isComplimentary: v.isComplimentary,
    includeQr: v.includeQr,
    qrTarget: encodeQrTarget(v.qrTarget, v.customQrUrl, v.customQrCaption || "Scan the QR"),
    backgroundPhotoUrl: v.backgroundPhotoUrl || null,
    meetingSnapshotAt: meeting.updatedAt,
  };

  const existed = await db.meetingInvitation.findUnique({ where: { meetingId }, select: { id: true } });
  await db.meetingInvitation.upsert({ where: { meetingId }, create: { meetingId, ...data }, update: data });

  await logActivity({
    userId: session.user.id,
    action: existed ? "meeting_invitation.updated" : "meeting_invitation.created",
    entity: "Meeting",
    entityId: meetingId,
  });

  revalidatePath(`/admin/invitations/${meetingId}`);
  revalidatePath("/admin/invitations");
  return {};
}

/**
 * Proxies an image through the server so it can be drawn onto the poster
 * canvas as a data: URL — a cross-origin <img> drawn straight from R2 would
 * taint the canvas and silently break PNG export (spec requirement #9).
 * Restricted to our own storage bucket: this is called with admin-controlled
 * input (ChiefGuest.photoUrl, or a URL just returned by our own presigned
 * upload flow), never arbitrary user-supplied URLs, so this allowlist also
 * closes off any accidental SSRF surface.
 */
export async function imageUrlToDataUrl(url: string): Promise<string> {
  await requireAdminSession();
  // Strict ownership check (same origin, `images/<file>` only, no traversal) — a bare startsWith(base) would also
  // accept look-alike hosts such as https://<base>.attacker.tld/…
  if (!isOwnStorageUrl(url, "image")) {
    throw new Error("Only images uploaded to this project's own storage can be used on the invitation.");
  }

  const res = await fetch(new URL(url).href);
  if (!res.ok) throw new Error("Could not load that image.");

  const contentType = res.headers.get("content-type") ?? "image/jpeg";
  if (!contentType.startsWith("image/")) throw new Error("That file isn't an image.");
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:${contentType};base64,${buffer.toString("base64")}`;
}
