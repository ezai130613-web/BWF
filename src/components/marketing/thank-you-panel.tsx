import { Container } from "@/components/ui/container";
import { SectionLabel } from "@/components/ui/section-label";
import { Button } from "@/components/ui/button";
import { TrackedAnchor } from "@/components/analytics/tracked-anchor";

const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER;

/** Shared "thank you for your submission" screen for /visit and /apply (2026-12-03). */
export function ThankYouPanel({
  label,
  title = "Thank you — your submission has been received.",
  notice,
  noticeTone = "ok",
  steps,
  whatsappLocation,
  children,
}: {
  label: string;
  title?: string;
  /** Extra status line shown above the steps (e.g. payment received / being confirmed). */
  notice?: string;
  noticeTone?: "ok" | "warn";
  steps: string[];
  whatsappLocation: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="py-24">
      <Container>
        <div className="mx-auto max-w-2xl rounded-sm border border-gold-500/40 p-8 text-center sm:p-12" role="status">
          <SectionLabel>{label}</SectionLabel>
          <h1 className="mt-4 font-display text-3xl text-ivory-100 sm:text-4xl">{title}</h1>
          {notice ? (
            <p
              className={`mx-auto mt-5 max-w-md rounded-md border px-4 py-3 text-sm ${
                noticeTone === "ok" ? "border-gold-500/40 bg-emerald-900 text-gold-300" : "border-amber-400/50 bg-emerald-900 text-amber-200"
              }`}
            >
              {notice}
            </p>
          ) : null}
          <div className="mt-6 text-left">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">What happens next</p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm text-slate-400">
              {steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          {children}
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            {WHATSAPP_NUMBER ? (
              <TrackedAnchor
                eventName="whatsapp_click"
                eventParams={{ location: whatsappLocation }}
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-gold-500/60 px-6 py-3 text-sm font-medium text-ivory-100 hover:border-gold-400 hover:text-gold-300"
              >
                Message BWF on WhatsApp
              </TrackedAnchor>
            ) : null}
            <Button href="/chapters" variant="primary">
              Explore BWF Chapters
            </Button>
            <Button href="/" variant="secondary">
              Back to Home
            </Button>
          </div>
        </div>
      </Container>
    </div>
  );
}
