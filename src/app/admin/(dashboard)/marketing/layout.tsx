import { notFound } from "next/navigation";
import { MARKETING_ENABLED } from "@/lib/marketing/enabled";

// Marketing Admin is switched off (src/lib/marketing/enabled.ts). proxy.ts
// already 404s every /admin/marketing/** URL; this is the in-app backstop.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  if (!MARKETING_ENABLED) notFound();
  return children;
}
