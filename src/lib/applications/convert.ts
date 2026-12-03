import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { computeActiveSlotKey, SLOT_TAKEN_ERROR } from "@/lib/members/slot";
import { findMatchingCompany } from "@/lib/companies/match";
import { slugify } from "@/lib/slugify";
import { addAdminRemark } from "@/lib/remarks";

/**
 * Turns a MembershipApplication into a real Member (+ its Company) and marks
 * the application PAID — shared by the explicit "Create member account"
 * button (convertApplicationToMember) and by setting the status to PAID
 * (updateApplicationStatus), so both paths follow exactly the same rules.
 *
 * Everything that can fail (company, member, slot, application update) runs in
 * ONE transaction, so a failed conversion leaves nothing half-done — no
 * orphan company, no PAID status without a member.
 *
 * Company: matched by GST number first (a GSTIN identifies a company more
 * reliably than its name), otherwise by normalized name; an existing company
 * only has its BLANK fields filled in, never overwritten. Otherwise a new
 * Company is created from the application's company fields.
 */

export type ConvertResult =
  | { ok: true; memberId: string; memberName: string; companyName: string; alreadyConverted: boolean }
  | { ok: false; error: string };

export async function convertApplication(opts: {
  applicationId: string;
  userId: string;
  /** Admin-only approval remark saved on the application and the new member. */
  remarks?: string;
  /**
   * Refuse when another member already uses the applicant's email (the
   * auto-on-PAID path — protects against creating a duplicate member). The
   * explicit button keeps its original behaviour (no such check).
   */
  checkDuplicateEmail?: boolean;
}): Promise<ConvertResult> {
  const { applicationId, userId } = opts;

  const application = await db.membershipApplication.findUnique({
    where: { id: applicationId },
    include: { convertedMember: { select: { id: true, name: true, company: { select: { name: true } } } } },
  });
  if (!application) return { ok: false, error: "Application not found." };

  if (application.convertedMember) {
    return {
      ok: true,
      memberId: application.convertedMember.id,
      memberName: application.convertedMember.name,
      companyName: application.convertedMember.company.name,
      alreadyConverted: true,
    };
  }
  if (!application.chapterId) {
    return { ok: false, error: "Assign a chapter before converting this application to a member." };
  }
  const chapterId = application.chapterId;

  if (opts.checkDuplicateEmail && application.email.trim()) {
    const sameEmail = await db.member.findFirst({
      where: { email: { equals: application.email.trim(), mode: "insensitive" } },
      select: { name: true },
    });
    if (sameEmail) {
      return { ok: false, error: `A member with this email already exists (${sameEmail.name}). Status not changed.` };
    }
  }

  // Cheap pre-check so the common "slot already taken" case reads clearly;
  // the unique constraint inside the transaction still guards the race.
  const slotKey = computeActiveSlotKey("ACTIVE", chapterId, application.categoryId);
  const slotHolder = slotKey ? await db.member.findUnique({ where: { activeSlotKey: slotKey }, select: { id: true } }) : null;
  if (slotHolder) return { ok: false, error: SLOT_TAKEN_ERROR };

  const companyDetails = {
    gstNumber: application.gstNumber,
    website: application.website,
    logoUrl: application.companyLogoUrl,
    description: application.companyInfo,
    instagramUrl: application.instagramUrl,
    linkedinUrl: application.linkedinUrl,
    youtubeUrl: application.youtubeUrl,
  };
  const gstOwner = application.gstNumber ? await db.company.findUnique({ where: { gstNumber: application.gstNumber } }) : null;
  let matched = gstOwner ?? (await findMatchingCompany(application.companyName));
  // Same-looking name but a DIFFERENT GST registration = a different legal entity: don't merge the member into it.
  // (A company's name isn't unique, so a separate company row with the application's own GSTIN is fine.)
  if (!gstOwner && matched && application.gstNumber) {
    const existingGst = (await db.company.findUnique({ where: { id: matched.id }, select: { gstNumber: true } }))?.gstNumber;
    if (existingGst && existingGst !== application.gstNumber) matched = null;
  }

  const baseSlug = slugify(application.name) || "member";

  try {
    const created = await db.$transaction(async (tx) => {
      let company: { id: string; name: string };
      if (matched) {
        const existing = await tx.company.findUniqueOrThrow({ where: { id: matched.id } });
        const blanks = Object.fromEntries(
          Object.entries(companyDetails).filter(([key, value]) => value && !existing[key as keyof typeof companyDetails]),
        );
        company = Object.keys(blanks).length > 0 ? await tx.company.update({ where: { id: existing.id }, data: blanks }) : existing;
      } else {
        company = await tx.company.create({ data: { name: application.companyName.trim(), ...companyDetails } });
      }

      let slug = baseSlug;
      let suffix = 2;
      while (await tx.member.findUnique({ where: { slug }, select: { id: true } })) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const member = await tx.member.create({
        data: {
          slug,
          name: application.name,
          designation: application.designation,
          email: application.email,
          phone: application.phone,
          whatsapp: application.whatsapp ?? application.phone,
          address: application.address,
          bio: application.bio,
          services: application.services,
          areasServed: application.areasServed,
          yearsInBusiness: application.yearsInBusiness,
          website: application.website,
          youtubeUrl: application.youtubeUrl,
          linkedinUrl: application.linkedinUrl,
          instagramUrl: application.instagramUrl,
          facebookUrl: application.facebookUrl,
          photoUrl: application.photoUrl,
          companyId: company.id,
          chapterId,
          categoryId: application.categoryId,
          activeSlotKey: slotKey,
        },
      });

      // Guarded: only the caller that flips convertedMemberId from null wins, so two
      // admins marking PAID at once can't create two members for one application.
      const claimed = await tx.membershipApplication.updateMany({
        where: { id: applicationId, convertedMemberId: null },
        data: { convertedMemberId: member.id, status: "PAID" },
      });
      if (claimed.count !== 1) throw new Error("already-converted");

      // Approval remarks recorded on the application now follow the member.
      await tx.adminRemark.updateMany({ where: { applicationId, memberId: null }, data: { memberId: member.id } });

      return { member, companyName: company.name };
    });

    await addAdminRemark({
      userId,
      context: "MEMBERSHIP_APPROVAL",
      body: opts.remarks,
      applicationId,
      memberId: created.member.id,
    });
    await logActivity({
      userId,
      action: "application.converted_to_member",
      entity: "MembershipApplication",
      entityId: applicationId,
      metadata: { memberId: created.member.id, company: created.companyName },
    });

    return { ok: true, memberId: created.member.id, memberName: created.member.name, companyName: created.companyName, alreadyConverted: false };
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : undefined;
    const alreadyConvertedByOther = error instanceof Error && error.message === "already-converted";

    // Someone else converted this application a moment ago (two admins marking PAID at once, or a double click): the loser's
    // transaction fails on the claim, or on the category slot the winner just took. Report the winner's result as success.
    if (alreadyConvertedByOther || code === "P2002") {
      const now = await db.membershipApplication.findUnique({
        where: { id: applicationId },
        include: { convertedMember: { select: { id: true, name: true, company: { select: { name: true } } } } },
      });
      if (now?.convertedMember) {
        return { ok: true, memberId: now.convertedMember.id, memberName: now.convertedMember.name, companyName: now.convertedMember.company.name, alreadyConverted: true };
      }
    }
    if (code === "P2002") {
      const target = JSON.stringify((error as { meta?: unknown }).meta ?? "");
      if (target.includes("activeSlotKey")) return { ok: false, error: SLOT_TAKEN_ERROR };
      if (target.includes("gstNumber")) {
        return { ok: false, error: "Another company already uses this GST number. Open Companies, fix the duplicate, then try again. Status not changed." };
      }
      if (target.includes("slug")) return { ok: false, error: "That member's web address was taken at the same moment — please try again. Status not changed." };
      console.error("convertApplication: unexpected unique violation", error);
      return { ok: false, error: "Couldn't create the member because a record with the same details already exists. Status not changed." };
    }
    throw error;
  }
}

/** Paths whose content changes when a member/company appears. */
export const CONVERSION_REVALIDATE_PATHS = ["/admin/members", "/admin/companies", "/members", "/", "/chapters", "/apply"] as const;

/** Refreshes every cached page a new member/company changes (member lists, chapter pages, category landing pages, the apply form's open slots). */
export function revalidateAfterConversion() {
  for (const path of CONVERSION_REVALIDATE_PATHS) revalidatePath(path);
  revalidatePath("/chapters/[slug]", "page");
  revalidatePath("/members/[slug]", "page");
  revalidatePath("/[slug]", "page");
}
