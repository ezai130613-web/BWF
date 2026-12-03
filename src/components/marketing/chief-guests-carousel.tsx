"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";

type Guest = {
  id: string;
  name: string;
  company: string;
  designation: string | null;
  photoUrl: string | null;
  /** True when the photo is on our own storage host (the only host Next's image optimizer is allowed to fetch). */
  optimizePhoto: boolean;
  /** The member who invited this guest (ACTIVE members only); href is null when their profile isn't public. */
  referrer: { name: string; company: string; href: string | null } | null;
};

/**
 * §"ADDITIONAL REQUIREMENT — CHIEF GUESTS": 3-at-a-time desktop / 1-at-a-time
 * mobile, arrows, swipe. Rather than tracking a breakpoint-aware page index
 * in JS, this scrolls the native horizontally-snapping row by exactly one
 * viewport-width of content per arrow click — which IS "next 3" on desktop
 * and "next 1" on mobile, automatically, at every width in between, and
 * comes with real touch-swipe scrolling for free.
 */
export function ChiefGuestsCarousel({ guests }: { guests: Guest[] }) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  function scrollByPage(direction: 1 | -1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative mt-10">
      <div
        ref={scrollerRef}
        className="flex snap-x snap-mandatory gap-6 overflow-x-auto scroll-smooth pb-4"
      >
        {guests.map((guest) => (
          <GuestCard key={guest.id} guest={guest} />
        ))}
      </div>

      {guests.length > 1 ? (
        <div className="mt-4 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => scrollByPage(-1)}
            aria-label="Previous Chief Guests"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-700 text-ivory-100 transition-colors hover:border-gold-500/50 hover:text-gold-400"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollByPage(1)}
            aria-label="Next Chief Guests"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-700 text-ivory-100 transition-colors hover:border-gold-500/50 hover:text-gold-400"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
              <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One card. The photo goes through Next's same-origin image route (/_next/image)
 * rather than straight to the storage host: some office/ISP networks block or
 * throttle the storage host's public address (r2.dev), which left an empty box.
 * No photo — or a photo that fails to load — shows a plain card (no empty
 * placeholder block).
 */
function GuestCard({ guest }: { guest: Guest }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = Boolean(guest.photoUrl) && !photoFailed;

  return (
    <div className="w-[85vw] flex-shrink-0 snap-start overflow-hidden rounded-sm border border-emerald-700 bg-emerald-900 sm:w-[45vw] lg:w-[calc((100%-3rem)/3)]">
      {showPhoto ? (
        <div className="relative aspect-[4/5] overflow-hidden bg-emerald-900">
          <Image
            src={guest.photoUrl!}
            alt={guest.name}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 45vw, 85vw"
            style={{ objectFit: "cover", objectPosition: "center top" }}
            // Photos on other hosts (pasted links) can't go through the optimizer, so load them directly.
            unoptimized={!guest.optimizePhoto}
            // Next replays an image error that happened before hydration, so onError is enough.
            onError={() => setPhotoFailed(true)}
          />
        </div>
      ) : null}
      <div className="p-5">
        <p className="font-display text-lg text-ivory-100">{guest.name}</p>
        {guest.designation ? <p className="mt-1 text-sm text-gold-400">{guest.designation}</p> : null}
        <p className="text-sm text-slate-400">{guest.company}</p>
        {guest.referrer ? (
          <p className="mt-3 inline-flex max-w-full flex-wrap items-center gap-x-1 rounded-full border border-gold-500/40 px-3 py-1 text-xs text-gold-300">
            <span className="text-slate-400">Referred by</span>
            {guest.referrer.href ? (
              <Link href={guest.referrer.href} className="font-medium hover:text-gold-400 hover:underline">
                {guest.referrer.name}
              </Link>
            ) : (
              <span className="font-medium">{guest.referrer.name}</span>
            )}
            <span className="text-slate-400">· {guest.referrer.company}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
