import { notFound } from "next/navigation";
import Link from "next/link";
import { getUserPermissionKeys, requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { VisitorStatusControl } from "@/components/admin/visitor-status-control";
import { VisitorNotesForm } from "@/components/admin/visitor-notes-form";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { VisitorPaidToggle } from "@/components/admin/visitor-paid-toggle";
import { PAYMENT_RELEVANT_STATUSES, visitorPaymentState } from "@/lib/visitors/payment";

export default async function VisitorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const visitor = await db.visitor.findUnique({
    where: { id },
    include: { category: true, chapter: true, meeting: true, referringMember: true },
  });
  if (!visitor) notFound();

  await requireChapterAccess(visitor.chapterId, "visitors:manage");
  const session = await requireAdminSession();
  const canMarkPaid = (await getUserPermissionKeys(session.user.id)).has("payments:approve");
  const payState = visitorPaymentState(visitor);
  const paymentRelevant = (PAYMENT_RELEVANT_STATUSES as readonly string[]).includes(visitor.status);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          <AdminPageIcon />{visitor.name}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          {visitor.category.name} · {visitor.chapter.name}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-6">
          <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
            <h2 className="text-sm font-semibold text-neutral-900">Visitor details</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-neutral-500">Phone</dt>
                <dd className="text-neutral-900">{visitor.phone}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Email</dt>
                <dd className="text-neutral-900">{visitor.email}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Company</dt>
                <dd className="text-neutral-900">{visitor.company ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Designation</dt>
                <dd className="text-neutral-900">{visitor.designation ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Registered for</dt>
                <dd className="text-neutral-900">{visitor.meeting?.title ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Date of visit</dt>
                <dd className="text-neutral-900">
                  {(visitor.visitDate ?? visitor.meeting?.startsAt)?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">Number of visitors</dt>
                <dd className="text-neutral-900">{visitor.visitorCount}</dd>
              </div>
              <div>
                <dt className="text-neutral-500">Purpose of visit</dt>
                <dd className="text-neutral-900">
                  {visitor.purposeOfVisit ? visitor.purposeOfVisit.replace(/_/g, " ") : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">Meeting option</dt>
                <dd className="text-neutral-900">
                  {visitor.meetingOption ? visitor.meetingOption.replace(/_/g, " ") : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">Referred by</dt>
                <dd className="text-neutral-900">
                  {visitor.referringMember ? (
                    <Link href={`/admin/members/${visitor.referringMember.id}`} className="underline">
                      {visitor.referringMember.name}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">Registered on</dt>
                <dd className="text-neutral-900">{visitor.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</dd>
              </div>
            </dl>
          </div>

          {visitor.paidOnlineAt ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
              <h2 className="text-sm font-semibold text-emerald-900">Paid online (Razorpay)</h2>
              <p className="mt-2 text-sm text-emerald-900">
                ₹{Number(visitor.paidOnlineAmountInr ?? 0).toLocaleString("en-IN")} on{" "}
                {visitor.paidOnlineAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                {visitor.razorpayPaymentId ? ` · Razorpay payment ${visitor.razorpayPaymentId}` : ""}
              </p>
            </div>
          ) : null}

          {visitor.paymentScreenshotUrl ? (
            <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
              <h2 className="text-sm font-semibold text-neutral-900">Payment screenshot</h2>
              <a href={visitor.paymentScreenshotUrl} target="_blank" rel="noopener noreferrer" className="mt-3 block w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element -- R2 URL, not a next/image-managed asset */}
                <img
                  src={visitor.paymentScreenshotUrl}
                  alt="Payment screenshot"
                  className="max-h-64 rounded-md border border-neutral-200 object-contain"
                />
              </a>
            </div>
          ) : null}

          <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
            <h2 className="text-sm font-semibold text-neutral-900">Notes</h2>
            <div className="mt-3">
              <VisitorNotesForm visitorId={visitor.id} notes={visitor.notes} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
            <h2 className="text-sm font-semibold text-neutral-900">Status</h2>
            <div className="mt-3">
              <VisitorStatusControl visitorId={visitor.id} status={visitor.status} />
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
            <h2 className="text-sm font-semibold text-neutral-900">Payment</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {payState === "RAZORPAY" ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Paid (Razorpay)</span>
              ) : payState === "MANUAL" ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  Paid (marked{visitor.markedPaidAt ? ` ${visitor.markedPaidAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""})
                </span>
              ) : visitor.purposeOfVisit === "CHIEF_GUEST" ? (
                <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-600">Free · Chief Guest (no charge)</span>
              ) : paymentRelevant || payState === "SCREENSHOT" ? (
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                  Not paid{payState === "SCREENSHOT" ? " · screenshot uploaded" : ""}
                </span>
              ) : (
                <span className="text-xs text-neutral-400">—</span>
              )}
              {canMarkPaid && payState !== "RAZORPAY" ? <VisitorPaidToggle visitorId={visitor.id} markedPaid={payState === "MANUAL"} /> : null}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
            <h2 className="text-sm font-semibold text-neutral-900">Ready to apply?</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Visitor interest doesn&rsquo;t auto-create a membership application (brief §17) —
              have them submit one, or take their details down over a call.
            </p>
            <Link
              href="/apply"
              target="_blank"
              className="mt-3 inline-block rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              Open Apply page →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
