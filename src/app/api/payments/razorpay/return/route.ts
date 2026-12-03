import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { finalizeRazorpayCheckout, isRazorpayConfigured } from "@/lib/payments/razorpay";
import { finalizeVisitorCheckout, isVisitorLink } from "@/lib/payments/visitor-razorpay";
import { SITE_URL } from "@/lib/site";

/**
 * Where Razorpay sends the browser after paying (2026-11-03). The query
 * string is only used to know WHICH link — whether it's paid is asked of
 * Razorpay's API inside finalize*Checkout(), so a hand-crafted URL can't mark
 * anything paid. Members land on /member/payments; visitors (2026-12-03, a
 * VisitorCheckout link) land on /visit/thank-you.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  let linkId = url.searchParams.get("razorpay_payment_link_id");
  const back = new URL("/member/payments", SITE_URL);

  // Razorpay also sends our own checkout id as razorpay_payment_link_reference_id. If the link id is missing or malformed, use it
  // to work out whose payment this is — so a visitor is never sent to the member login.
  const referenceId = url.searchParams.get("razorpay_payment_link_reference_id");
  if ((!linkId || !/^plink_[A-Za-z0-9]+$/.test(linkId)) && referenceId && /^[A-Za-z0-9]{8,40}$/.test(referenceId)) {
    const visitorCheckout = await db.visitorCheckout.findUnique({ where: { id: referenceId }, select: { linkId: true } });
    if (visitorCheckout) {
      linkId = visitorCheckout.linkId;
    } else {
      const memberCheckout = await db.razorpayCheckout.findUnique({ where: { id: referenceId }, select: { linkId: true } });
      if (memberCheckout) linkId = memberCheckout.linkId;
    }
  }

  if (!isRazorpayConfigured() || !linkId || !/^plink_[A-Za-z0-9]+$/.test(linkId)) {
    back.searchParams.set("online", "error");
    return NextResponse.redirect(back);
  }

  if (await isVisitorLink(linkId)) {
    const thanks = new URL("/visit/thank-you", SITE_URL);
    try {
      const outcome = await finalizeVisitorCheckout(linkId);
      thanks.searchParams.set("payment", outcome === "PAID" || outcome === "ALREADY_PAID" ? "paid" : outcome === "EXPIRED" ? "expired" : "pending");
    } catch (err) {
      console.error("razorpay return (visitor)", err);
      thanks.searchParams.set("payment", "pending");
    }
    return NextResponse.redirect(thanks);
  }

  try {
    const outcome = await finalizeRazorpayCheckout(linkId);
    back.searchParams.set("online", outcome === "PAID" || outcome === "ALREADY_PAID" ? "paid" : outcome === "EXPIRED" ? "expired" : "pending");
  } catch (err) {
    console.error("razorpay return", err);
    // The webhook will still confirm it; tell the member to refresh shortly.
    back.searchParams.set("online", "pending");
  }
  return NextResponse.redirect(back);
}
