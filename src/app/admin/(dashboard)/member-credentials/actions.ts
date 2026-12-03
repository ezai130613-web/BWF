"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission, requireRecentAuth } from "@/lib/auth/rbac";
import { hashPassword } from "@/lib/auth/password";
import { assignUsernames, generateTemporaryPassword } from "@/lib/auth/member-credentials";
import { memberCredentialsPdf } from "@/lib/auth/credentials-pdf";
import { logActivity } from "@/lib/audit";

/**
 * Bulk temporary member credentials (2026-10-03). Super Admin only
 * (`users:manage`), behind the same 15-minute recent-auth step-up as other
 * account-level actions. Usernames/password scheme: see
 * src/lib/auth/member-credentials.ts. Only hashes are stored.
 *
 * Only creates logins for members who have none. Resetting a password is done
 * one member at a time, by hand, on the member's own page (2026-12-04) — the
 * old "reset everyone" / bulk-reissue actions were removed on purpose.
 */

export type IssuedCredential = {
  memberId: string;
  memberName: string;
  chapter: string;
  category: string;
  username: string;
  password: string;
};

export type CredentialsResult = { error?: string; issued?: IssuedCredential[]; skipped?: number };

const HASH_BATCH = 8;

/** A fresh temporary password and its salted hash per account. */
async function freshPasswords(count: number) {
  const passwords = Array.from({ length: count }, generateTemporaryPassword);
  const hashes: string[] = [];
  for (let i = 0; i < count; i += HASH_BATCH) {
    hashes.push(...(await Promise.all(passwords.slice(i, i + HASH_BATCH).map(hashPassword))));
  }
  return { passwords, hashes };
}

/** Logins for every ACTIVE member that doesn't have one yet (no auth check — callers do it). */
async function createMissingLogins(): Promise<{ issued: IssuedCredential[]; skipped: number }> {
  const members = await db.member.findMany({
    where: { status: "ACTIVE", userId: null },
    include: { chapter: true, category: true },
    orderBy: [{ chapter: { name: "asc" } }, { name: "asc" }],
  });
  if (members.length === 0) return { issued: [], skipped: 0 };

  const memberRole = await db.role.findUniqueOrThrow({ where: { key: "MEMBER" } });
  const usernameByMember = await assignUsernames(members);
  const usernames = members.map((m) => usernameByMember.get(m.id)!);
  const { passwords, hashes } = await freshPasswords(members.length);

  const issued: IssuedCredential[] = [];
  let skipped = 0;
  const now = new Date();

  for (const [i, member] of members.entries()) {
    try {
      await db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: member.name,
            username: usernames[i],
            password: hashes[i],
            mustChangePassword: true,
            temporaryPasswordIssuedAt: now,
            roles: { create: { roleId: memberRole.id } },
          },
        });
        // Guarded link: if another admin granted this member access in the
        // meantime, roll this member's new login back rather than orphan it.
        const linked = await tx.member.updateMany({ where: { id: member.id, userId: null }, data: { userId: user.id } });
        if (linked.count !== 1) throw new Error("already-linked");
      });
      issued.push({
        memberId: member.id,
        memberName: member.name,
        chapter: member.chapter.name,
        category: member.category.name,
        username: usernames[i],
        password: passwords[i],
      });
    } catch {
      skipped += 1;
    }
  }
  return { issued, skipped };
}

/** Creates a login for every ACTIVE member that doesn't have one yet. */
export async function generateMemberCredentials(): Promise<CredentialsResult> {
  const session = await requirePermission("users:manage");
  requireRecentAuth(session);

  const { issued, skipped } = await createMissingLogins();
  if (issued.length === 0 && skipped === 0) return { issued: [], skipped: 0 };

  await logActivity({
    userId: session.user.id,
    action: "member.credentials_generated",
    entity: "Member",
    metadata: { count: issued.length, skipped },
  });

  revalidatePath("/admin/member-credentials");
  return { issued, skipped };
}

/** The just-issued sheet as a PDF (base64). Built from what the admin's browser holds; nothing is stored. */
export async function credentialsPdf(rows: IssuedCredential[]): Promise<{ error?: string; base64?: string }> {
  await requirePermission("users:manage");
  if (rows.length === 0) return { error: "Nothing to put in the PDF." };
  const pdf = await memberCredentialsPdf(rows);
  return { base64: pdf.toString("base64") };
}
