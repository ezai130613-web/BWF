/**
 * One-off (2026-12-03, client request): members whose name starts with initials
 * ("K. Ramanathan", "AK Tangavel") get the initials moved to the end
 * ("Ramanathan K.", "Tangavel AK"). Names with no leading initial are untouched.
 * Member.slug is NOT changed (public URLs stay stable).
 *
 *   npx tsx scripts/flip-initial-names.ts            # dry run — read-only, prints before → after
 *   npx tsx scripts/flip-initial-names.ts --apply    # writes (backs the old names up first)
 *   npx tsx scripts/flip-initial-names.ts --self-test
 *
 * A login User is renamed too only when its name exactly equals the member's old name.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { flipInitialFirstName } from "@/lib/members/flip-initials";

const SELF_TEST: [string, string][] = [
  ["K. Ramanathan", "Ramanathan K."],
  ["AK Tangavel", "Tangavel AK"],
  ["Joseph Velu", "Joseph Velu"],
  ["Er. Sangeetha A", "Er. Sangeetha A"],
  ["Dr. K. Ramanathan", "Dr. Ramanathan K."],
  ["A. K. Ramanathan", "Ramanathan A. K."],
  ["A.K. Ramanathan", "Ramanathan A.K."],
  ["S Kumar", "Kumar S"],
  ["S. P. Raja Kumar", "Raja Kumar S. P."],
  ["Om Prakash", "Om Prakash"],
  ["Raj K", "Raj K"],
  ["K.R. Vijay", "Vijay K.R."],
  ["Er. R. Anand", "Er. Anand R."],
  ["Mr. AK Tangavel", "Mr. Tangavel AK"],
  ["R", "R"],
  ["A. K.", "A. K."],
  ["  M.  Suresh  ", "Suresh M."],
  ["Ar. V Raman", "Ar. Raman V"],
  ["VK Sundar Raj", "Sundar Raj VK"],
  ["ram kumar", "ram kumar"],
];

async function main() {
  if (process.argv.includes("--self-test")) {
    let bad = 0;
    for (const [input, want] of SELF_TEST) {
      const got = flipInitialFirstName(input);
      if (got !== want) {
        bad++;
        console.log(`FAIL  "${input}" → "${got}" (wanted "${want}")`);
      }
    }
    console.log(bad ? `${bad} failing` : `All ${SELF_TEST.length} name checks passed.`);
    process.exitCode = bad ? 1 : 0;
    return;
  }

  const { db } = await import("@/lib/db");
  const apply = process.argv.includes("--apply");
  try {
    const members = await db.member.findMany({ select: { id: true, name: true, slug: true, status: true, userId: true }, orderBy: { name: "asc" } });
    const changes = members
      .map((m) => ({ ...m, newName: flipInitialFirstName(m.name) }))
      .filter((m) => m.newName !== m.name);

    // A linked login is renamed only if its name is exactly the member's old name.
    const linked = changes.filter((c) => c.userId);
    const loginUsers = linked.length ? await db.user.findMany({ where: { id: { in: linked.map((c) => c.userId!) } }, select: { id: true, name: true } }) : [];
    const loginById = new Map(loginUsers.map((u) => [u.id, u.name]));
    const users = linked.filter((c) => loginById.get(c.userId!) === c.name);

    console.log(`${members.length} member(s); ${changes.length} to change.\n`);
    for (const c of changes) {
      const lead = c.name.split(/\s+/).filter((t) => /^(?:[A-Z]{1,3}\.?|(?:[A-Z]\.){2,4}[A-Z]?)$/.test(t)).length;
      console.log(`${c.name}  →  ${c.newName}${lead >= 3 ? "   ⚠ 3+ leading initials" : ""}${c.status !== "ACTIVE" ? `   [${c.status}]` : ""}`);
    }
    if (users.length) console.log(`\n${users.length} login user(s) share an exact member name and will be renamed too.`);

    if (!apply) {
      console.log("\nDry run — nothing written. Re-run with --apply to save.");
      return;
    }

    const dir = "scripts/output";
    mkdirSync(dir, { recursive: true });
    const backup = `${dir}/member-names-before-flip-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(backup, JSON.stringify(changes.map(({ id, name, newName, slug }) => ({ id, slug, oldName: name, newName })), null, 2));
    console.log(`\nBackup of old names: ${backup}`);

    await db.$transaction(async (tx) => {
      for (const c of changes) {
        await tx.member.update({ where: { id: c.id }, data: { name: c.newName } });
        if (c.userId && loginById.get(c.userId) === c.name) await tx.user.update({ where: { id: c.userId }, data: { name: c.newName } });
      }
      await tx.auditLog.create({
        data: { action: "members.names_flipped", entity: "Member", metadata: { count: changes.length, backup, changes: changes.map((c) => ({ id: c.id, from: c.name, to: c.newName })) } },
      });
    });
    console.log(`Updated ${changes.length} member name(s).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
