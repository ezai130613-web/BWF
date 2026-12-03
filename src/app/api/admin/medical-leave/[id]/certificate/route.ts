import { NextResponse } from "next/server";
import { getChapterScope, requireAdminSession } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { storedCertificateKey } from "@/lib/medical-leave";
import { createSignedDownloadUrl } from "@/lib/storage";

/**
 * Opens a member's medical certificate (2026-12-04) through a 5-minute signed link — the file's address is never
 * stored or shown. Same access as the Medical Leave page (roster:manage; a Chapter Admin only for their own
 * chapter's members). Each view is written to the activity log.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const scope = await getChapterScope("roster:manage");
  const session = await requireAdminSession();
  const { id } = await params;

  const leave = await db.medicalLeave.findUnique({
    where: { id },
    select: { certificateUrl: true, memberId: true, member: { select: { chapterId: true, name: true } } },
  });
  if (!leave || (scope !== "ALL" && leave.member.chapterId !== scope)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const key = storedCertificateKey(leave.certificateUrl);
  if (!key) return NextResponse.json({ error: "No medical certificate on this leave." }, { status: 404 });

  const url = await createSignedDownloadUrl(key);
  await logActivity({
    userId: session.user.id,
    action: "medical_leave.certificate_viewed",
    entity: "MedicalLeave",
    entityId: id,
    metadata: { memberId: leave.memberId, member: leave.member.name },
  });
  return NextResponse.redirect(url, { headers: { "Cache-Control": "no-store" } });
}
