import { notFound } from "next/navigation";
import Link from "next/link";
import { requireChapterAccess } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { EditMemberForm } from "@/components/admin/edit-member-form";
import { MemberPortalAccess } from "@/components/admin/member-portal-access";
import { ReviewProfileRevisionForm } from "@/components/admin/review-profile-revision-form";
import { MemberTestimonials } from "@/components/admin/member-testimonials";
import { MemberInductionForm } from "@/components/admin/member-induction-form";
import { MemberMembershipForm } from "@/components/admin/member-membership-form";
import { istDateKey } from "@/lib/payments/dates";
import { addDaysKey } from "@/lib/payments/membership-term";
import { getNumberSetting } from "@/lib/settings";
import { MemberBirthdayForm } from "@/components/admin/member-birthday-form";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { AdminRemarksList } from "@/components/admin/admin-remarks";
import { AddRemarkForm } from "@/components/admin/add-remark-form";
import { getMemberRemarks } from "@/lib/remarks";
import { addMemberRemark } from "../actions";

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const member = await db.member.findUnique({
    where: { id },
    include: { company: true, chapter: true, category: true, user: true },
  });
  if (!member) notFound();

  await requireChapterAccess(member.chapterId, "members:manage");

  const inductionCandidates = await db.member.findMany({
    where: { chapterId: member.chapterId, status: "ACTIVE", id: { not: member.id } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const pendingRevision = await db.memberProfileRevision.findFirst({
    where: { memberId: member.id, status: "PENDING" },
    orderBy: { createdAt: "desc" },
  });

  const testimonials = await db.testimonial.findMany({
    where: { memberId: member.id },
    orderBy: { createdAt: "desc" },
  });

  // Visitor Management System (2026-09-18), spec §5: "Link each
  // member-invited visit to the inviting member profile ... distinguish
  // unique visitors from total visits." Read-only — no scoring logic here,
  // PointsConfig's existing VISITOR ActivityType (entered via Roster) stays
  // the actual mechanism for awarding points.
  const invitedVisits = await db.visitorAttendance.findMany({
    where: { invitingMemberId: member.id },
    include: { visitorProfile: true, meeting: true, chapter: true },
    orderBy: { createdAt: "desc" },
  });
  const remarks = await getMemberRemarks(member.id);

  // Which membership terms already have a payment recorded on the website (term = year it starts in).
  const termPayments = await db.payment.findMany({
    where: { memberId: member.id, type: "MEMBERSHIP", membershipYear: { not: null }, status: { in: ["APPROVED", "PENDING_APPROVAL", "CLARIFICATION_REQUESTED"] } },
    select: { membershipYear: true, status: true },
  });
  const termStanding: Record<number, "APPROVED" | "PENDING"> = {};
  for (const p of termPayments) {
    if (p.membershipYear === null) continue;
    if (p.status === "APPROVED") termStanding[p.membershipYear] = "APPROVED";
    else if (termStanding[p.membershipYear] !== "APPROVED") termStanding[p.membershipYear] = "PENDING";
  }

  const uniqueVisitorCount = new Set(invitedVisits.map((v) => v.visitorProfileId)).size;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          <AdminPageIcon />{member.name}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          {member.chapter.name} · {member.category.name} · {member.company.name}
        </p>
        <Link href={`/members/${member.slug}`} target="_blank" className="mt-1 inline-block text-sm text-neutral-500 hover:text-emerald-800">
          View public profile /members/{member.slug} →
        </Link>
      </div>

      <MemberPortalAccess
        memberId={member.id}
        memberName={member.name}
        memberStatus={member.status}
        linkedUser={member.user ? { email: member.user.email, username: member.user.username, status: member.user.status, mustChangePassword: member.user.mustChangePassword } : null}
      />

      <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold text-neutral-900">Admin remarks</h2>
          <p className="text-xs text-neutral-500">
            {remarks.length} remark{remarks.length === 1 ? "" : "s"} · internal, never shown to the member
          </p>
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          Remarks from membership approval, renewal (annual membership payment) reviews, and any added here. Remarks
          can&rsquo;t be edited or deleted, so they&rsquo;re always available when this member is considered again.
        </p>
        <div className="mt-4 max-h-96 overflow-y-auto">
          <AdminRemarksList remarks={remarks} />
        </div>
        <div className="mt-4 border-t border-neutral-100 pt-4">
          <AddRemarkForm
            action={addMemberRemark}
            hiddenFields={{ memberId: member.id }}
            contexts={[
              { value: "GENERAL", label: "General" },
              { value: "RENEWAL", label: "Renewal" },
            ]}
          />
        </div>
      </div>

      {pendingRevision ? (
        <ReviewProfileRevisionForm
          revisionId={pendingRevision.id}
          proposed={pendingRevision.changes as Record<string, unknown>}
          current={member}
        />
      ) : null}

      <EditMemberForm member={member} />

      <MemberInductionForm
        memberId={member.id}
        currentReferredByMemberId={member.referredByMemberId}
        candidates={inductionCandidates}
      />

      <MemberMembershipForm
        memberId={member.id}
        joinedKey={istDateKey(member.joinedAt)}
        todayKey={istDateKey(new Date())}
        windowEndKey={addDaysKey(istDateKey(new Date()), await getNumberSetting("membership.dueDaysBefore"))}
        paidTerms={member.membershipPaidTerms}
        inSystem={termStanding}
      />

      <MemberBirthdayForm memberId={member.id} birthDay={member.birthDay} birthMonth={member.birthMonth} birthYear={member.birthYear} />

      <MemberTestimonials memberId={member.id} testimonials={testimonials} />

      <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">Visitors Invited</h2>
          <p className="text-xs text-neutral-500">
            {uniqueVisitorCount} unique visitor{uniqueVisitorCount === 1 ? "" : "s"} · {invitedVisits.length} total visit
            {invitedVisits.length === 1 ? "" : "s"}
          </p>
        </div>
        {invitedVisits.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">No visitors invited yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-100">
            {invitedVisits.map((visit) => (
              <li key={visit.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <p className="font-medium text-neutral-900">{visit.visitorProfile.name}</p>
                  <p className="text-xs text-neutral-500">
                    {visit.chapter.name} · {visit.meeting.title} · {visit.meeting.startsAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                    visit.status === "PRESENT" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                  }`}
                >
                  {visit.status === "PRESENT" ? "Present" : "Absent"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
