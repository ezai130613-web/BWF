import type { Metadata } from "next";
import { getContent } from "@/lib/content";
import { QrPaymentBlock } from "@/components/ui/qr-payment-block";
import { ThankYouPanel } from "@/components/marketing/thank-you-panel";

export const metadata: Metadata = {
  title: "Thank you — Visit a BWF Chapter",
  robots: { index: false, follow: false },
};

const NOTICES: Record<string, { text: string; tone: "ok" | "warn" }> = {
  paid: { text: "Payment received — thank you. Your visit is registered and paid.", tone: "ok" },
  pending: { text: "We're confirming your payment with Razorpay. This can take a few minutes; you don't need to pay again.", tone: "warn" },
  expired: { text: "Your payment link expired before payment was completed. Please register again, or pay by QR / bank transfer and message us the screenshot.", tone: "warn" },
  failed: { text: "You're registered, but we couldn't open the online payment page. Please pay by QR / bank transfer below and send us the screenshot on WhatsApp.", tone: "warn" },
};

export default async function VisitThankYouPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const { payment } = await searchParams;
  const notice = payment && Object.hasOwn(NOTICES, payment) ? NOTICES[payment] : undefined;
  const showQr = payment === "failed" || payment === "expired";
  const content = showQr ? await getContent(["payment.qrCodeUrl", "payment.upiId", "payment.bankAccountName"]) : null;

  return (
    <ThankYouPanel
      label="Visit BWF"
      notice={notice?.text}
      noticeTone={notice?.tone}
      whatsappLocation="visit_thank_you"
      steps={[
        "Our team verifies your registration and payment.",
        "We share your chapter meeting details (date, time and venue) with you by email / WhatsApp.",
        "Arrive a few minutes early — a BWF member will welcome you.",
      ]}
    >
      {content?.["payment.qrCodeUrl"] ? (
        <div className="mt-6 text-left">
          <QrPaymentBlock qrCodeUrl={content["payment.qrCodeUrl"]} upiId={content["payment.upiId"]} payeeName={content["payment.bankAccountName"]} />
        </div>
      ) : null}
    </ThankYouPanel>
  );
}
