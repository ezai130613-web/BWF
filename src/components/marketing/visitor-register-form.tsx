"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { registerVisitor, type RegisterVisitorState } from "@/app/(public)/visit/actions";
import { trackEvent } from "@/lib/analytics";
import { BankPaymentDetails } from "@/components/marketing/bank-payment-details";
import { MAX_VISITORS_PER_BOOKING, visitorFeeBreakdown, visitorFeeTotals } from "@/lib/visitors/pricing";

const initialState: RegisterVisitorState = {};

type Option = { id: string; name: string };
/** One bookable meeting date from the BWF calendar (see src/lib/visitors/visit-dates.ts). */
type VisitDate = { key: string; label: string };

export function VisitorRegisterForm({
  categories,
  visitDates,
  members,
  meetingId,
  fixedChapter,
  defaultPurpose,
  qrCodeUrl,
  visitorMeetingOnlyFee,
  visitorMeetingBreakfastFee,
  visitorMeetingOnlyBase,
  visitorMeetingBreakfastBase,
  bankAccountName,
  bankAccountNumber,
  bankIfsc,
  upiId,
  bankName,
  razorpayEnabled = false,
}: {
  categories: Option[];
  /** /visit only: the upcoming calendar dates to choose from. Not used on the fixed-meeting page. */
  visitDates?: VisitDate[];
  members: Option[];
  meetingId?: string;
  fixedChapter?: Option;
  /** Pre-selects the Purpose of Visit dropdown — e.g. deep-linked from /chief-guest. */
  defaultPurpose?: string;
  qrCodeUrl?: string | null;
  visitorMeetingOnlyFee?: string | null;
  visitorMeetingBreakfastFee?: string | null;
  /** Per-person fee before GST, as a number — for the live "₹944 × 2 = ₹1,888" total. */
  visitorMeetingOnlyBase?: number | null;
  visitorMeetingBreakfastBase?: number | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  upiId?: string | null;
  bankName?: string | null;
  /** True when Razorpay keys are configured — shows "Pay online" as the main payment option. */
  razorpayEnabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(registerVisitor, initialState);
  const router = useRouter();
  const [payMethod, setPayMethod] = useState<"RAZORPAY" | "QR">(razorpayEnabled ? "RAZORPAY" : "QR");
  // Chief Guests are admitted free (client, 2026-12-08): no meeting option, fee or payment section for them.
  const [purpose, setPurpose] = useState(defaultPurpose ?? "");
  const isChiefGuest = purpose === "CHIEF_GUEST";
  const [meetingOption, setMeetingOption] = useState<"" | "MEETING_ONLY" | "MEETING_BREAKFAST">("");
  const [visitorCount, setVisitorCount] = useState(1);
  const baseFee = meetingOption === "MEETING_ONLY" ? visitorMeetingOnlyBase : meetingOption === "MEETING_BREAKFAST" ? visitorMeetingBreakfastBase : null;
  const noDates = !fixedChapter && (visitDates?.length ?? 0) === 0;

  useEffect(() => {
    if (!state?.success) return;
    trackEvent("visitor_registration", { meetingId });
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (state.checkoutUrl) {
      // Off to Razorpay's hosted page; it returns via /api/payments/razorpay/return → /visit/thank-you.
      window.location.href = state.checkoutUrl;
    } else {
      router.push(state.paymentFailed ? "/visit/thank-you?payment=failed" : "/visit/thank-you");
    }
  }, [state?.success, state?.checkoutUrl, state?.paymentFailed, meetingId, router]);

  if (state?.success) {
    return (
      <div className="rounded-sm border border-gold-500/40 p-8 text-center" role="status">
        <p className="font-display text-2xl text-ivory-100">
          {state.checkoutUrl ? "Registered — taking you to Razorpay…" : "Thank you — your submission has been received."}
        </p>
        <p className="mt-3 text-sm text-slate-400">
          {state.checkoutUrl
            ? "Please complete your payment on the Razorpay page. Don't close this window."
            : "One moment — opening your confirmation page."}
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {meetingId ? <input type="hidden" name="meetingId" value={meetingId} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Full Name
          <input
            name="name"
            required
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Mobile Number
          <input
            name="phone"
            required
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
          Email Address
          <input
            name="email"
            type="email"
            required
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Company Name (optional)
          <input
            name="company"
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Designation (optional)
          <input
            name="designation"
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Business Category
          <select
            name="categoryId"
            required
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          >
            <option value="">Select…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300">
          Number of Visitors
          <select
            name="visitorCount"
            required
            value={visitorCount}
            onChange={(e) => setVisitorCount(Number(e.target.value))}
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          >
            {Array.from({ length: MAX_VISITORS_PER_BOOKING }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        {fixedChapter ? (
          <div className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
            Chapter
            <p className="rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100">
              {fixedChapter.name}
            </p>
          </div>
        ) : (
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
            Date of Visit
            <select
              name="visitSlot"
              required
              disabled={noDates}
              defaultValue=""
              className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none disabled:opacity-60"
            >
              <option value="" disabled>
                {noDates ? "No upcoming meetings are open for registration right now" : "Select a meeting date…"}
              </option>
              {visitDates?.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal text-slate-500">
              Dates come from the BWF calendar — each one is a chapter meeting you can attend.
            </span>
          </label>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
          Purpose of Visit
          <select
            name="purposeOfVisit"
            required
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          >
            <option value="" disabled>
              Select…
            </option>
            <option value="PROSPECTIVE_MEMBER">I am exploring BWF Membership</option>
            <option value="END_CONSUMER">I am an End Consumer / Have a Construction Requirement</option>
            <option value="CHIEF_GUEST">I would like to visit as a Chief Guest / Business Connect</option>
          </select>
        </label>

        {isChiefGuest ? (
          <p className="rounded-md border border-gold-500/40 bg-emerald-900/60 px-4 py-3 text-sm text-ivory-100 sm:col-span-2">
            Chief Guests attend free of charge — there is nothing to pay.
          </p>
        ) : (
          <>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
          Meeting Option (prebooking rate)
          <select
            name="meetingOption"
            required
            value={meetingOption}
            onChange={(e) => setMeetingOption(e.target.value as typeof meetingOption)}
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          >
            <option value="" disabled>
              Select…
            </option>
            <option value="MEETING_ONLY">Meeting Only — {visitorMeetingOnlyFee ?? "TBC"}</option>
            <option value="MEETING_BREAKFAST">
              Meeting + Networking Breakfast — {visitorMeetingBreakfastFee ?? "TBC"}
            </option>
          </select>
          <span className="text-xs font-normal text-slate-500">
            Walk-in (onspot) pricing is higher — see Meeting Charges on the Chapters page.
          </span>
        </label>

        {baseFee ? (
          <div className="rounded-md border border-gold-500/40 bg-emerald-900/60 px-4 py-3 text-sm text-ivory-100 sm:col-span-2" aria-live="polite">
            <span className="text-slate-400">Amount to pay (incl. 18% GST): </span>
            <span className="font-medium">{visitorFeeBreakdown(baseFee, visitorCount)}</span>
            <span className="block text-xs text-slate-500">
              {visitorFeeTotals(baseFee, visitorCount).visitors} visitor{visitorCount === 1 ? "" : "s"} × {`₹${visitorFeeTotals(baseFee, 1).perHead.toLocaleString("en-IN")}`} per person.
            </span>
          </div>
        ) : null}

          </>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-300 sm:col-span-2">
          Referred by a member? (optional)
          <select
            name="referringMemberId"
            className="w-full min-w-0 rounded-md border border-emerald-600 bg-emerald-900 px-3 py-2 text-sm text-ivory-100 focus:border-gold-500 focus:outline-none"
          >
            <option value="">None</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isChiefGuest ? null : <input type="hidden" name="payMethod" value={payMethod} />}
      {razorpayEnabled && !isChiefGuest ? (
        <fieldset className="rounded-sm border border-emerald-700 p-5">
          <legend className="px-2 text-sm font-medium text-ivory-100">How would you like to pay?</legend>
          <label className="flex cursor-pointer items-start gap-3 py-1.5 text-sm text-slate-300">
            <input type="radio" name="payMethodChoice" checked={payMethod === "RAZORPAY"} onChange={() => setPayMethod("RAZORPAY")} className="mt-1 accent-gold-500" />
            <span>
              <span className="font-medium text-ivory-100">Pay online with Razorpay</span> (recommended)
              <span className="block text-xs text-slate-500">UPI, cards or net banking — nothing to upload; your payment is confirmed automatically.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 py-1.5 text-sm text-slate-300">
            <input type="radio" name="payMethodChoice" checked={payMethod === "QR"} onChange={() => setPayMethod("QR")} className="mt-1 accent-gold-500" />
            <span>
              <span className="font-medium text-ivory-100">Pay by QR / bank transfer</span>
              <span className="block text-xs text-slate-500">Scan the QR, then upload your payment screenshot.</span>
            </span>
          </label>
        </fieldset>
      ) : null}

      {payMethod === "QR" && !isChiefGuest ? (
      <BankPaymentDetails
        qrCodeUrl={qrCodeUrl ?? null}
        accountName={bankAccountName ?? null}
        accountNumber={bankAccountNumber ?? null}
        ifsc={bankIfsc ?? null}
        upiId={upiId ?? null}
        bankName={bankName ?? null}
        screenshotFieldName="paymentScreenshotUrl"
      />
      ) : null}

      {state?.error ? <p className="text-sm text-red-400">{state.error}</p> : null}

      <button
        type="submit"
        disabled={pending || noDates}
        className="self-start rounded-full bg-gold-500 px-6 py-2.5 text-sm font-medium text-emerald-950 hover:bg-gold-400 disabled:opacity-50"
      >
        {pending ? "Submitting…" : payMethod === "RAZORPAY" && !isChiefGuest ? "Register & Pay Online" : "Register My Visit"}
      </button>
    </form>
  );
}
