import type { Metadata } from "next";
import { ThankYouPanel } from "@/components/marketing/thank-you-panel";

export const metadata: Metadata = {
  title: "Thank you — Apply for BWF Membership",
  robots: { index: false, follow: false },
};

export default function ApplyThankYouPage() {
  return (
    <ThankYouPanel
      label="Apply for Membership"
      title="Thank you — your application has been received."
      whatsappLocation="apply_thank_you"
      steps={[
        "The BWF team reviews your application and your payment details.",
        "We will contact you shortly by email / phone about the next steps.",
        "Once approved, you will receive your member login to activate your account.",
      ]}
    />
  );
}
