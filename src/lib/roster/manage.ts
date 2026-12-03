import { db } from "@/lib/db";
import { requireChapterAccess } from "@/lib/auth/rbac";
import { getAddableOpenCategories, getOpenCategories } from "@/lib/chapters/availability";
import { getLeaderboard } from "@/lib/points/score";
import { slugify } from "@/lib/slugify";
import { membersHiddenFromRoster } from "@/lib/medical-leave";

/**
 * Roster Sheet interactive management (2026-09-16 correction) — data loading
 * for the `/admin/roster/[meetingId]` wizard. One loader,
 * `getRosterWizardData()`, computed once server-side and handed to a client
 * wizard as plain data — same precedent as the Phase 7 `/apply` wizard
 * ("the multi-step UI runs entirely client-side off that one payload, no
 * extra round-trips as the applicant moves through steps").
 *
 * Saving lives in the sibling actions.ts ("use server"), not here — this
 * file is a plain server-side module imported by the wizard's page.tsx.
 */

// Same "Founder/Co-Founder are fixed founding roles" convention as
// src/app/admin/(dashboard)/chapters/[id]/page.tsx and
// src/lib/roster/generate.ts's cover-page band.
const FOUNDING_ROLE_ORDER = ["FOUNDER", "CO_FOUNDER"] as const;

export type RosterWizardLeadershipEntry = {
  memberId: string;
  memberName: string;
  photoUrl: string | null;
  roleLabel: string;
};

export type RosterWizardAssignmentEntry = {
  memberId: string;
  memberName: string;
  photoUrl: string | null;
  roleLabel: string;
  group: "PRESIDENT" | "SECRETARY" | "TREASURER";
};

export type RosterWizardChiefGuest = {
  id: string;
  name: string;
  company: string | null;
  designation: string | null;
  photoUrl: string | null;
};

export type RosterWizardCategory = { id: string; name: string };

export type RosterWizardMember = {
  id: string;
  name: string;
  designation: string | null;
  company: string;
  email: string | null;
  phone: string | null;
  categoryName: string;
  photoUrl: string | null;
  score: number;
  /** Live overall activity points (src/lib/points/score.ts) — the system value the score defaults to. */
  systemPoints: number;
  /** Holds a Coordinator role (RosterAssignment) — listed only when "include coordinators" is ticked. */
  isCoordinator: boolean;
  /** Is the chapter's Founder / Co-Founder — listed only when "include founders" is ticked. */
  isFounder: boolean;
};

export type RosterWizardData = {
  meetingId: string;
  meetingTitle: string;
  meetingStartsAt: string;
  chapterId: string;
  chapterName: string;

  chiefGuestCandidates: RosterWizardChiefGuest[];
  selectedChiefGuestIds: string[];

  foundingTeam: RosterWizardLeadershipEntry[];
  leadershipTeam: RosterWizardLeadershipEntry[];
  coordinators: RosterWizardAssignmentEntry[];

  allOtherMembers: RosterWizardMember[];

  openCategoryCandidates: RosterWizardCategory[];
  selectedOpenCategoryIds: string[];
  /** Suggestions for the step's "Add more" box — see getAddableOpenCategories(). */
  addableOpenCategories: RosterWizardCategory[];

  notesEnabled: boolean;
  includeCoordinators: boolean;
  includeFounders: boolean;
  isSaved: boolean;
  orderMode: "AUTO" | "MANUAL";
};

/**
 * Coordinator and Founder/Co-Founder member ids for a chapter. They keep
 * their own sections at the top of the roster; whether they *also* appear
 * in the bottom "All Other Members" table is a per-roster choice
 * (`Roster.includeCoordinators` / `includeFounders`), off by default. Shared
 * between the wizard loader below and the save action
 * (src/app/admin/(dashboard)/roster/[meetingId]/actions.ts), which
 * re-derives this server-side rather than trusting the client.
 *
 * Leadership Team members (President, Secretary, …) are unaffected: they
 * appear in "All Other Members" as before (2026-09-16 client correction).
 */
export async function getSpecialMemberIds(chapterId: string): Promise<{ coordinatorIds: Set<string>; founderIds: Set<string> }> {
  const [assignments, founders] = await Promise.all([
    db.rosterAssignment.findMany({ where: { chapterId }, select: { memberId: true } }),
    db.chapterLeadership.findMany({ where: { chapterId, role: { key: { in: [...FOUNDING_ROLE_ORDER] } } }, select: { memberId: true } }),
  ]);
  return { coordinatorIds: new Set(assignments.map((a) => a.memberId)), founderIds: new Set(founders.map((f) => f.memberId)) };
}

/** True when a member should be left out of "All Other Members" given the roster's two tick-boxes. */
export function isHiddenSpecialMember(
  m: { isCoordinator: boolean; isFounder: boolean },
  includeCoordinators: boolean,
  includeFounders: boolean,
): boolean {
  if (!m.isCoordinator && !m.isFounder) return false;
  return !((m.isCoordinator && includeCoordinators) || (m.isFounder && includeFounders));
}

/** Returns null if the meeting doesn't exist. Throws (via requireChapterAccess) if the caller can't manage this meeting's chapter's roster. */
export async function getRosterWizardData(meetingId: string): Promise<RosterWizardData | null> {
  const meeting = await db.meeting.findUnique({ where: { id: meetingId }, include: { chapter: true } });
  if (!meeting) return null;

  await requireChapterAccess(meeting.chapterId, "roster:manage");

  // Members on medical leave who are set to "don't show in the roster sheet" on this meeting's date.
  const onLeave = await membersHiddenFromRoster(meeting.startsAt);

  const [existingRoster, chiefGuestCandidates, leadership, assignments, openCategoryCandidates, addableOpenCategories] = await Promise.all([
    db.roster.findUnique({
      where: { meetingId },
      include: { chiefGuests: true, openCategories: true, scores: true },
    }),
    db.chiefGuest.findMany({
      where: { chapterId: meeting.chapterId },
      orderBy: [{ displayOrder: "asc" }, { visitedAt: "desc" }],
    }),
    db.chapterLeadership.findMany({
      where: { chapterId: meeting.chapterId },
      include: { member: true, role: true },
      orderBy: { startedAt: "asc" },
    }),
    db.rosterAssignment.findMany({
      where: { chapterId: meeting.chapterId },
      include: { member: true, role: true },
      orderBy: [{ group: "asc" }, { role: { order: "asc" } }, { createdAt: "asc" }],
    }),
    getOpenCategories(meeting.chapterId),
    getAddableOpenCategories(meeting.chapterId),
  ]);

  const foundingTeam = FOUNDING_ROLE_ORDER.map((key) => leadership.find((l) => l.role.key === key && !onLeave.has(l.memberId)))
    .filter((l): l is (typeof leadership)[number] => Boolean(l))
    .map((l) => ({ memberId: l.memberId, memberName: l.member.name, photoUrl: l.member.photoUrl, roleLabel: l.role.label }));

  const leadershipTeam = leadership
    .filter((l) => !(FOUNDING_ROLE_ORDER as readonly string[]).includes(l.role.key) && !onLeave.has(l.memberId))
    .map((l) => ({ memberId: l.memberId, memberName: l.member.name, photoUrl: l.member.photoUrl, roleLabel: l.role.label }));

  const coordinators = assignments.filter((a) => !onLeave.has(a.memberId)).map((a) => ({
    memberId: a.memberId,
    memberName: a.member.name,
    photoUrl: a.member.photoUrl,
    roleLabel: a.role.label,
    group: a.group,
  }));

  const { coordinatorIds, founderIds } = await getSpecialMemberIds(meeting.chapterId);

  const members = await db.member.findMany({
    where: {
      chapterId: meeting.chapterId,
      status: "ACTIVE",
      rosterEligible: true,
      ...(onLeave.size ? { id: { notIn: [...onLeave] } } : {}),
    },
    include: { company: true, category: true },
    orderBy: { joinedAt: "asc" },
  });

  // Scores come from each member's live overall activity points
  // (2026-10-03 correction — replaces the earlier carry-forward from the
  // previous meeting's roster). One batched leaderboard query for the whole
  // chapter, not one per member.
  const leaderboard = await getLeaderboard(members.map((m) => m.id));
  const pointsByMember = new Map(leaderboard.map((row) => [row.memberId, row.total]));

  const existingScoreByMember = new Map((existingRoster?.scores ?? []).map((s) => [s.memberId, s]));
  const maxExistingOrder = existingRoster?.scores.length ? Math.max(...existingRoster.scores.map((s) => s.order)) : -1;

  // A brand-new roster starts auto-ranked by points (stable, so ties keep
  // joinedAt order). Reopening a saved roster keeps its saved positions
  // and scores — including any manual edits — appending members who are
  // new since that save.
  const autoRank = new Map(
    [...members]
      .map((m, idx) => ({ id: m.id, idx, points: pointsByMember.get(m.id) ?? 0 }))
      .sort((a, b) => b.points - a.points || a.idx - b.idx)
      .map((m, rank) => [m.id, rank]),
  );

  const membersWithOrder = members.map((m, idx) => {
    const existing = existingScoreByMember.get(m.id);
    const systemPoints = pointsByMember.get(m.id) ?? 0;
    const score = existing?.score ?? systemPoints;
    const order = existing ? existing.order : existingRoster ? maxExistingOrder + 1 + idx : autoRank.get(m.id)!;
    return { id: m.id, name: m.name, designation: m.designation, company: m.company.name, email: m.email, phone: m.phone, categoryName: m.category.name, photoUrl: m.photoUrl, score, systemPoints, order };
  });
  // Coordinators / founders (when listed at all) always sit after the regular
  // members; within each group the saved / ranked order applies.
  const isSpecial = (id: string) => coordinatorIds.has(id) || founderIds.has(id);
  membersWithOrder.sort((a, b) => Number(isSpecial(a.id)) - Number(isSpecial(b.id)) || a.order - b.order);
  const allOtherMembers: RosterWizardMember[] = membersWithOrder.map((m) => ({
    id: m.id,
    name: m.name,
    designation: m.designation,
    company: m.company,
    email: m.email,
    phone: m.phone,
    categoryName: m.categoryName,
    photoUrl: m.photoUrl,
    score: m.score,
    systemPoints: m.systemPoints,
    isCoordinator: coordinatorIds.has(m.id),
    isFounder: founderIds.has(m.id),
  }));

  const selectedChiefGuestIds = existingRoster
    ? existingRoster.chiefGuests.map((g) => g.id)
    : meeting.chiefGuestId
      ? [meeting.chiefGuestId]
      : [];

  const selectedOpenCategoryIds = existingRoster
    ? existingRoster.openCategories.map((c) => c.id)
    : openCategoryCandidates.map((c) => c.id);

  return {
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    meetingStartsAt: meeting.startsAt.toISOString(),
    chapterId: meeting.chapterId,
    chapterName: meeting.chapter.name,

    chiefGuestCandidates: chiefGuestCandidates.map((g) => ({
      id: g.id,
      name: g.name,
      company: g.company,
      designation: g.designation,
      photoUrl: g.photoUrl,
    })),
    selectedChiefGuestIds,

    foundingTeam,
    leadershipTeam,
    coordinators,

    allOtherMembers,

    openCategoryCandidates,
    selectedOpenCategoryIds,
    addableOpenCategories,

    notesEnabled: existingRoster?.notesEnabled ?? false,
    includeCoordinators: existingRoster?.includeCoordinators ?? false,
    includeFounders: existingRoster?.includeFounders ?? false,
    isSaved: Boolean(existingRoster?.savedAt),
    orderMode: existingRoster?.orderMode ?? "AUTO",
  };
}

/**
 * Puts a category into the curated Open Categories list
 * (`showInOpenCategories`) — so it's offered on later rosters too, not just
 * this one — creating it if no category by that name (or slug) exists yet.
 * A new category starts hidden from /apply: it was added for the roster,
 * and the application form's list is curated separately in
 * /admin/categories. Refuses a deactivated category, or one an active
 * member of this chapter already holds (it isn't open here). Caller does
 * the access check (roster:manage on this chapter).
 */
export async function addOpenCategoryForChapter(
  chapterId: string,
  rawName: string,
): Promise<{ category?: RosterWizardCategory; change?: "created" | "shown" | "none"; error?: string }> {
  const name = rawName.replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80) return { error: "Enter a category name (2–80 characters)." };
  const slug = slugify(name);
  if (!slug) return { error: "Enter a category name with letters or numbers." };

  const existing = await db.category.findFirst({
    where: { OR: [{ slug }, { name: { equals: name, mode: "insensitive" } }] },
  });

  if (!existing) {
    const created = await db.category.create({ data: { name, slug, showInOpenCategories: true, showOnApplyForm: false } });
    return { category: { id: created.id, name: created.name }, change: "created" };
  }

  if (!existing.isActive) return { error: `"${existing.name}" is deactivated — reactivate it in Categories first.` };
  const heldHere = await db.member.count({ where: { chapterId, status: "ACTIVE", categoryId: existing.id } });
  if (heldHere > 0) return { error: `"${existing.name}" is already taken by a member of this chapter, so it isn't open.` };
  if (existing.showInOpenCategories) return { category: { id: existing.id, name: existing.name }, change: "none" };

  await db.category.update({ where: { id: existing.id }, data: { showInOpenCategories: true } });
  return { category: { id: existing.id, name: existing.name }, change: "shown" };
}
