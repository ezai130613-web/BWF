"use server";

import { revalidatePath } from "next/cache";
import { requireMemberProfile } from "@/lib/auth/rbac";
import { recordConsumer as record } from "@/lib/member-activities/record";

/** Validation and the write live in src/lib/member-activities/record.ts, shared with the mobile app's API. */
export async function recordConsumer(_prevState: { error?: string; success?: boolean } | undefined, formData: FormData) {
  const { session, member } = await requireMemberProfile();

  // The shared recorder (also used by the mobile app) keeps these optional; the web form requires them.
  const input = Object.fromEntries(formData);
  if (!/^[+\d][\d\s()-]{5,}$/.test(String(input.phone ?? "").trim())) return { error: "Enter a valid mobile number for the consumer.", success: false };
  if (!String(input.siteProject ?? "").trim()) return { error: "Enter the site or project they are working on.", success: false };

  const result = await record({ userId: session.user.id, memberId: member.id }, input);
  if (!result.ok) return { error: result.error, success: false };

  revalidatePath("/member/consumers");
  return { error: undefined, success: true };
}
