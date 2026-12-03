import { db } from "@/lib/db";
import { Container } from "@/components/ui/container";
import { SectionLabel } from "@/components/ui/section-label";
import { Button } from "@/components/ui/button";
import { ChiefGuestsCarousel } from "@/components/marketing/chief-guests-carousel";
import { ChiefGuestsSignedIn } from "@/components/marketing/chief-guests-signed-in";

type ReferrerRow = {
  name: string;
  slug: string;
  status: string;
  chapter: { status: string };
  company: { name: string };
} | null;

/** The "Referred by" tag — only for ACTIVE referrers; links to their profile only when that page is public. */
function toReferrer(m: ReferrerRow) {
  if (!m || m.status !== "ACTIVE") return null;
  // Mirrors /members/[slug]: ACTIVE member in a non-draft chapter.
  return { name: m.name, company: m.company.name, href: m.chapter.status !== "DRAFT" ? `/members/${m.slug}` : null };
}

/**
 * Reused on both the homepage and /chief-guest ("Leaders Who Have Joined Us") off the same
 * live ChiefGuest catalog — never duplicate the query/markup for a second copy. Defaults
 * reproduce the original homepage-only copy/behavior exactly, so the homepage's own
 * `<ChiefGuestsSection />` call (no props) is unaffected by this generalization.
 */
export async function ChiefGuestsSection({
  sectionLabel = "Chief Guests at BWF",
  heading = "Industry leaders and decision-makers who have connected with the BWF community.",
  cta,
  hideWhenEmpty = true,
}: {
  sectionLabel?: string;
  heading?: string;
  cta?: { label: string; href: string };
  hideWhenEmpty?: boolean;
}) {
  const guests = await db.chiefGuest.findMany({
    where: { isPublished: true },
    include: {
      // Only public-safe fields — no phone/email ever reach the page props.
      referredByMember: {
        select: { name: true, slug: true, status: true, chapter: { select: { status: true } }, company: { select: { name: true } } },
      },
    },
    orderBy: [{ displayOrder: "asc" }, { visitedAt: "desc" }, { createdAt: "desc" }],
  });

  if (guests.length === 0 && hideWhenEmpty) return null;

  // next.config.ts only lets the image optimizer fetch from the storage host (STORAGE_PUBLIC_URL); a photo
  // pasted from any other host must be loaded directly or it would 400 and silently drop to a plain card.
  const storageHost = (() => {
    try {
      return process.env.STORAGE_PUBLIC_URL ? new URL(process.env.STORAGE_PUBLIC_URL).hostname : null;
    } catch {
      return null;
    }
  })();
  const isStoragePhoto = (url: string | null) => {
    if (!url || !storageHost) return false;
    try {
      const u = new URL(url);
      return u.protocol === "https:" && u.hostname === storageHost;
    } catch {
      return false;
    }
  };

  return (
    <section className="bg-emerald-800 py-28">
      <Container>
        <SectionLabel>{sectionLabel}</SectionLabel>
        <p className="mt-6 max-w-xl font-display text-3xl leading-snug text-ivory-100 sm:text-4xl">
          {heading}
        </p>

        {guests.length > 0 ? (
          <ChiefGuestsSignedIn>
            <ChiefGuestsCarousel
              guests={guests.map((g) => ({
                id: g.id,
                name: g.name,
                company: g.company ?? "",
                designation: g.designation,
                photoUrl: g.photoUrl,
                optimizePhoto: isStoragePhoto(g.photoUrl),
                referrer: toReferrer(g.referredByMember),
              }))}
            />
          </ChiefGuestsSignedIn>
        ) : (
          <p className="mt-10 text-sm text-slate-400">
            Distinguished guests who join BWF meetings will be featured here soon.
          </p>
        )}

        {cta ? (
          <Button href={cta.href} variant="primary" className="mt-10">
            {cta.label}
          </Button>
        ) : null}
      </Container>
    </section>
  );
}
