"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { normalizeCompanyName } from "@/lib/companies/normalize";
import { GST_FORMAT_ERROR, isValidGstNumber, normalizeGstNumber } from "@/lib/companies/gst";

const SOCIAL_FIELDS = [
  { key: "instagramUrl", label: "Instagram link" },
  { key: "linkedinUrl", label: "LinkedIn link" },
  { key: "youtubeUrl", label: "YouTube link" },
] as const;

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

/** Trimmed social links from the form (blank → null); returns a readable error for anything that isn't an http(s) link. */
function readSocialLinks(formData: FormData): { error: string } | { links: { instagramUrl: string | null; linkedinUrl: string | null; youtubeUrl: string | null } } {
  const links = { instagramUrl: null, linkedinUrl: null, youtubeUrl: null } as { instagramUrl: string | null; linkedinUrl: string | null; youtubeUrl: string | null };
  for (const { key, label } of SOCIAL_FIELDS) {
    const value = String(formData.get(key) ?? "").trim().slice(0, 500);
    if (value && !isHttpUrl(value)) return { error: `The ${label} must start with http:// or https://` };
    links[key] = value || null;
  }
  return { links };
}

const createSchema = z.object({
  name: z.string().min(1, "Name is required"),
  website: z.string().optional(),
  description: z.string().optional(),
  logoUrl: z.string().optional(),
  gstNumber: z.string().optional(),
});

export async function createCompany(_prevState: { error?: string } | undefined, formData: FormData) {
  const session = await requirePermission("companies:manage");

  const parsed = createSchema.safeParse({
    name: formData.get("name"),
    website: formData.get("website") || undefined,
    description: formData.get("description") || undefined,
    logoUrl: formData.get("logoUrl") || undefined,
    gstNumber: formData.get("gstNumber") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const social = readSocialLinks(formData);
  if ("error" in social) return { error: social.error };

  const gstNumber = parsed.data.gstNumber ? normalizeGstNumber(parsed.data.gstNumber) : undefined;
  if (gstNumber && !isValidGstNumber(gstNumber)) return { error: GST_FORMAT_ERROR };

  // Same duplicate rules as adding a company from the Add member form.
  const target = normalizeCompanyName(parsed.data.name);
  const existing = await db.company.findMany({ select: { name: true, gstNumber: true } });
  const duplicate = existing.find((c) => normalizeCompanyName(c.name) === target);
  if (duplicate) return { error: `“${duplicate.name}” already exists.` };
  const gstOwner = gstNumber ? existing.find((c) => c.gstNumber === gstNumber) : undefined;
  if (gstOwner) return { error: `GST number ${gstNumber} is already registered to “${gstOwner.name}”.` };

  const company = await db.company.create({ data: { ...parsed.data, ...social.links, name: parsed.data.name.trim(), gstNumber } });

  await logActivity({
    userId: session.user.id,
    action: "company.created",
    entity: "Company",
    entityId: company.id,
  });

  revalidatePath("/admin/companies");
  revalidatePath("/admin/members");
  return { error: undefined };
}

const updateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  website: z.string().trim().max(500).optional(),
  description: z.string().trim().max(5000).optional(),
  logoUrl: z.string().trim().max(1000).optional(),
  gstNumber: z.string().trim().max(40).optional(),
});

/**
 * 2026-12-04 — edit a company in place, so a correction (name, website, GST,
 * description, logo) doesn't mean opening each member. Same duplicate rules as
 * create, ignoring the company being edited. Blank optional fields clear the value.
 */
export async function updateCompany(companyId: string, _prevState: { error?: string; ok?: boolean } | undefined, formData: FormData) {
  const session = await requirePermission("companies:manage");

  const parsed = updateSchema.safeParse({
    name: formData.get("name"),
    website: formData.get("website") || undefined,
    description: formData.get("description") || undefined,
    logoUrl: formData.get("logoUrl") || undefined,
    gstNumber: formData.get("gstNumber") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const current = await db.company.findUnique({ where: { id: companyId } });
  if (!current) return { error: "Company not found (it may have been removed)." };

  const social = readSocialLinks(formData);
  if ("error" in social) return { error: social.error };

  const { website, logoUrl } = parsed.data;
  if (website && !isHttpUrl(website)) return { error: "The website must start with http:// or https://" };
  if (logoUrl && !isHttpUrl(logoUrl)) return { error: "The logo must be an uploaded image or a link starting with http:// or https://" };

  const gstNumber = parsed.data.gstNumber ? normalizeGstNumber(parsed.data.gstNumber) : null;
  if (gstNumber && !isValidGstNumber(gstNumber)) return { error: GST_FORMAT_ERROR };

  const target = normalizeCompanyName(parsed.data.name);
  const others = await db.company.findMany({ where: { id: { not: companyId } }, select: { name: true, gstNumber: true } });
  // Only when the name actually changed — otherwise two pre-existing near-duplicates could never be edited (even just to fix a website).
  const nameChanged = normalizeCompanyName(current.name) !== target;
  const duplicate = nameChanged ? others.find((c) => normalizeCompanyName(c.name) === target) : undefined;
  if (duplicate) return { error: `“${duplicate.name}” already exists.` };
  const gstOwner = gstNumber ? others.find((c) => c.gstNumber === gstNumber) : undefined;
  if (gstOwner) return { error: `GST number ${gstNumber} is already registered to “${gstOwner.name}”.` };

  await db.company.update({
    where: { id: companyId },
    data: {
      name: parsed.data.name,
      website: website || null,
      description: parsed.data.description || null,
      logoUrl: logoUrl || null,
      gstNumber,
      ...social.links,
    },
  });

  await logActivity({
    userId: session.user.id,
    action: "company.updated",
    entity: "Company",
    entityId: companyId,
    metadata: {
      before: { name: current.name, website: current.website, gstNumber: current.gstNumber, logoUrl: current.logoUrl, instagramUrl: current.instagramUrl, linkedinUrl: current.linkedinUrl, youtubeUrl: current.youtubeUrl },
      after: { name: parsed.data.name, website: website || null, gstNumber, logoUrl: logoUrl || null, ...social.links },
    },
  });

  revalidatePath("/admin/companies");
  revalidatePath("/admin/members");
  revalidatePath("/members");
  revalidatePath("/members/[slug]", "page");
  revalidatePath("/chapters/[slug]", "page");
  revalidatePath("/");
  return { ok: true };
}
