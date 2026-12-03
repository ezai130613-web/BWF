"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { slugify } from "@/lib/slugify";

const createSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
});

export async function createCategory(_prevState: { error?: string } | undefined, formData: FormData) {
  const session = await requirePermission("categories:manage");

  const parsed = createSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const slug = slugify(parsed.data.name);
  const existing = await db.category.findUnique({ where: { slug } });
  if (existing) return { error: "A category with that name already exists." };

  const category = await db.category.create({
    data: { name: parsed.data.name, slug, description: parsed.data.description },
  });

  await logActivity({
    userId: session.user.id,
    action: "category.created",
    entity: "Category",
    entityId: category.id,
  });

  revalidatePath("/admin/categories");
  revalidatePath("/");
  revalidatePath("/chapters/[slug]", "page");
  revalidatePath("/apply");
  return { error: undefined };
}

export async function toggleCategoryActive(categoryId: string) {
  const session = await requirePermission("categories:manage");

  const category = await db.category.findUniqueOrThrow({ where: { id: categoryId } });
  await db.category.update({ where: { id: categoryId }, data: { isActive: !category.isActive } });

  await logActivity({
    userId: session.user.id,
    action: category.isActive ? "category.deactivated" : "category.activated",
    entity: "Category",
    entityId: categoryId,
  });

  revalidatePath("/admin/categories");
  revalidatePath("/");
  revalidatePath("/chapters/[slug]", "page");
  revalidatePath("/apply");
}

/**
 * Roster correction (2026-09-15) — separate from `isActive`. Only affects
 * the generated roster's "Open Categories" section; doesn't touch new
 * applications, member profile category, or anything else `isActive` gates.
 */
export async function toggleShowInOpenCategories(categoryId: string) {
  const session = await requirePermission("categories:manage");

  const category = await db.category.findUniqueOrThrow({ where: { id: categoryId } });
  await db.category.update({ where: { id: categoryId }, data: { showInOpenCategories: !category.showInOpenCategories } });

  await logActivity({
    userId: session.user.id,
    action: category.showInOpenCategories ? "category.hidden_from_open_categories" : "category.shown_in_open_categories",
    entity: "Category",
    entityId: categoryId,
  });

  revalidatePath("/admin/categories");
}

/**
 * Correction (2026-10-13) — whether /apply offers this category to a new
 * applicant. Separate from `isActive` (which also gates the members
 * directory, admin forms, etc.) and from `showInOpenCategories` (roster).
 */
export async function toggleShowOnApplyForm(categoryId: string) {
  const session = await requirePermission("categories:manage");

  const category = await db.category.findUniqueOrThrow({ where: { id: categoryId } });
  await db.category.update({ where: { id: categoryId }, data: { showOnApplyForm: !category.showOnApplyForm } });

  await logActivity({
    userId: session.user.id,
    action: category.showOnApplyForm ? "category.hidden_from_apply_form" : "category.shown_on_apply_form",
    entity: "Category",
    entityId: categoryId,
  });

  revalidatePath("/admin/categories");
  revalidatePath("/apply");
}

const updateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().trim().max(2000).optional(),
});

/**
 * 2026-12-04 — edit a category in place (name, description and the three
 * switches). The category's own `slug` is deliberately NOT changed when the
 * name changes. The public "<category>-in-<location>" landing pages are built
 * from the NAME, so a rename does move that page's address — the old address
 * (built from the unchanged slug) is kept working and redirects permanently to
 * the new one (see src/lib/seo/programmatic.ts and src/app/(public)/[slug]).
 */
export async function updateCategory(categoryId: string, _prevState: { error?: string; ok?: boolean } | undefined, formData: FormData) {
  const session = await requirePermission("categories:manage");

  const parsed = updateSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const current = await db.category.findUnique({ where: { id: categoryId } });
  if (!current) return { error: "Category not found (it may have been removed)." };

  // Same duplicate rule as create: no two categories with the same name (ignoring case / spacing).
  const wanted = parsed.data.name.toLowerCase().replace(/\s+/g, " ");
  const others = await db.category.findMany({ where: { id: { not: categoryId } }, select: { name: true } });
  const clash = others.find((c) => c.name.toLowerCase().replace(/\s+/g, " ").trim() === wanted);
  if (clash) return { error: `A category named “${clash.name}” already exists.` };

  const isActive = formData.get("isActive") === "on";
  const showOnApplyForm = formData.get("showOnApplyForm") === "on";
  const showInOpenCategories = formData.get("showInOpenCategories") === "on";

  const updated = await db.category.update({
    where: { id: categoryId },
    data: {
      name: parsed.data.name,
      description: parsed.data.description || null,
      isActive,
      showOnApplyForm,
      showInOpenCategories,
    },
  });

  await logActivity({
    userId: session.user.id,
    action: "category.updated",
    entity: "Category",
    entityId: categoryId,
    metadata: {
      before: { name: current.name, isActive: current.isActive, showOnApplyForm: current.showOnApplyForm, showInOpenCategories: current.showInOpenCategories },
      after: { name: updated.name, isActive, showOnApplyForm, showInOpenCategories },
    },
  });

  revalidatePath("/admin/categories");
  revalidatePath("/admin/members");
  revalidatePath("/");
  revalidatePath("/apply");
  revalidatePath("/members");
  revalidatePath("/members/[slug]", "page");
  revalidatePath("/chapters/[slug]", "page");
  revalidatePath("/[slug]", "page");
  return { ok: true };
}
