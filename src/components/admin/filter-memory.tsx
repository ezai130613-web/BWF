"use client";

/**
 * Sticky list filters for the whole admin (2026-12-05).
 *
 * Problem: admin list pages keep their filters in the URL (plain GET forms).
 * Opening a detail page and coming back through a sidebar/back link loads the
 * bare path with no query string, so every filter was lost.
 *
 * Mechanism (mounted once in the (dashboard) layout, so new pages get it free):
 *  - Detect: a page "has filters" if `main` contains a GET form whose action
 *    is the page itself. The remembered keys are ONLY the names of that
 *    form's own fields (minus `page`, buttons, files, passwords) - one-off
 *    state like ?saved=1, ?error=, ?flash is never remembered, and ?page is
 *    never remembered (a restored list always opens on page 1).
 *  - Save: whenever the URL carries one of the form's keys, the non-blank
 *    ones are stored (localStorage, key = user id + pathname; it survives tab
 *    close/reload and is per admin login, entries expire after 30 days).
 *    All the form's keys present but blank => the filters are cleared. A
 *    submit handler does the same up front, so a form submitted completely
 *    blank (even one that yields a bare URL) clears the memory.
 *  - Restore: landing on that pathname with an EMPTY query string (sidebar,
 *    "back to list" link, plain link) does router.replace(path + saved
 *    query). An explicit non-empty query (dashboard tile deep links, etc.)
 *    always wins and overwrites the memory. Browser back/forward is never
 *    "restored over" - history entries are respected as-is. The list is
 *    dimmed while the replace is in flight to avoid showing a flash of
 *    unfiltered rows.
 *  - Clear: clicking a link inside `main` that points to the same bare
 *    pathname (the existing "Reset"/"Clear filters" links) or any link with
 *    `data-clear-filters` wipes the memory for that page.
 *
 * Because the restored filters live in the real URL, export/download/print
 * links that are built from the current query keep working unchanged.
 */

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const STORAGE_PREFIX = "bwf.adminFilters.v1";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const IGNORED_KEYS = new Set(["page"]);
const IGNORED_TYPES = new Set(["submit", "button", "reset", "image", "file", "password"]);

type Entry = { q: string; t: number };

function storageKey(userId: string, pathname: string) {
  return `${STORAGE_PREFIX}:${userId}:${pathname}`;
}

function readEntry(userId: string, pathname: string): string | null {
  try {
    const raw = window.localStorage.getItem(storageKey(userId, pathname));
    if (!raw) return null;
    const entry = JSON.parse(raw) as Entry;
    if (!entry.q || Date.now() - entry.t > MAX_AGE_MS) {
      window.localStorage.removeItem(storageKey(userId, pathname));
      return null;
    }
    return entry.q;
  } catch {
    return null;
  }
}

function writeEntry(userId: string, pathname: string, query: string) {
  try {
    if (!query) window.localStorage.removeItem(storageKey(userId, pathname));
    else window.localStorage.setItem(storageKey(userId, pathname), JSON.stringify({ q: query, t: Date.now() } satisfies Entry));
  } catch {
    // Storage unavailable (private mode / quota) - filters just won't stick.
  }
}

/** GET forms in `main` that submit back to the current page. */
function filterForms(pathname: string): HTMLFormElement[] {
  return Array.from(document.querySelectorAll<HTMLFormElement>('main form[method="get" i]')).filter((form) => {
    try {
      return new URL(form.action, window.location.href).pathname === pathname;
    } catch {
      return false;
    }
  });
}

/** Names of the filter controls across the page's GET forms. */
function filterKeys(forms: HTMLFormElement[]): Set<string> {
  const keys = new Set<string>();
  for (const form of forms) {
    for (const el of Array.from(form.elements)) {
      const control = el as HTMLInputElement;
      const name = control.name;
      if (!name || IGNORED_KEYS.has(name) || control.disabled) continue;
      if (control.tagName === "FIELDSET" || control.tagName === "OBJECT") continue;
      if (control.tagName === "INPUT" && IGNORED_TYPES.has(control.type)) continue;
      if (control.tagName === "BUTTON") continue;
      keys.add(name);
    }
  }
  return keys;
}

/** Only the form's own keys, non-blank, in the order they appear. */
function pickFilters(params: URLSearchParams, keys: Set<string>): string {
  const out = new URLSearchParams();
  params.forEach((value, key) => {
    if (keys.has(key) && value.trim() !== "") out.append(key, value);
  });
  return out.toString();
}

function hasAnyKey(params: URLSearchParams, keys: Set<string>) {
  for (const key of params.keys()) if (keys.has(key)) return true;
  return false;
}

export function FilterMemory({ userId, children }: { userId: string; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const search = searchParams.toString();
  const poppedRef = useRef(false);
  const lastUrlRef = useRef({ pathname, search });
  // Bumped when the query of a filter page changes through a soft navigation
  // (restore, Reset link, pagination): remounts the page so the forms'
  // uncontrolled defaultValue controls show the new URL's values instead of
  // whatever the old DOM nodes held.
  const [remountKey, setRemountKey] = useState(0);

  // Back/forward navigations are history, not "landing" - never restore over them.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onPop = () => {
      poppedRef.current = true;
      // The flag is consumed by the navigation effect; expire it in case the
      // pop landed on the same URL and no effect ran.
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        poppedRef.current = false;
      }, 3000);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Explicit clears: Reset/Clear links and blank/changed form submissions.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || !anchor.closest("main")) return;
      let sameBarePath = false;
      try {
        const url = new URL(anchor.href, window.location.href);
        sameBarePath = url.origin === window.location.origin && url.pathname === window.location.pathname && !url.search;
      } catch {
        // ignore unparsable hrefs
      }
      if (sameBarePath || anchor.hasAttribute("data-clear-filters")) {
        writeEntry(userId, window.location.pathname, "");
      }
    };
    const onSubmit = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (!form || form.tagName !== "FORM" || !form.closest("main")) return;
      if ((form.getAttribute("method") ?? "").toLowerCase() !== "get") return;
      let samePage = false;
      try {
        samePage = new URL(form.action, window.location.href).pathname === window.location.pathname;
      } catch {
        // ignore
      }
      if (!samePage) return;
      const keys = filterKeys([form]);
      const params = new URLSearchParams();
      new FormData(form).forEach((value, key) => {
        if (typeof value === "string") params.append(key, value);
      });
      writeEntry(userId, window.location.pathname, pickFilters(params, keys));
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [userId]);

  // Save / restore on every navigation. The list page may stream in after the
  // layout commits, so wait (briefly) for its filter form to show up.
  useEffect(() => {
    const main = document.querySelector("main");
    if (main) main.style.opacity = "";
    const popped = poppedRef.current;
    poppedRef.current = false;
    const last = lastUrlRef.current;
    const searchChangedInPlace = last.pathname === pathname && last.search !== search;
    lastUrlRef.current = { pathname, search };
    let observer: MutationObserver | null = null;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    let unDim: ReturnType<typeof setTimeout> | undefined;

    const apply = () => {
      const forms = filterForms(pathname);
      if (forms.length === 0) return false;
      const keys = filterKeys(forms);
      if (keys.size === 0) return true;
      if (searchChangedInPlace) setRemountKey((n) => n + 1);
      const params = new URLSearchParams(search);
      if (search) {
        // Explicit query. Remember it if it carries the form's own keys
        // (blank values = the user cleared everything); one-off params like
        // ?saved=1 leave the memory alone.
        if (hasAnyKey(params, keys)) writeEntry(userId, pathname, pickFilters(params, keys));
        return true;
      }
      if (popped) return true;
      const saved = readEntry(userId, pathname);
      if (!saved) return true;
      // Only restore keys this page's form still has.
      const restored = pickFilters(new URLSearchParams(saved), keys);
      if (!restored) return true;
      if (main) {
        main.style.opacity = "0.4";
        unDim = setTimeout(() => {
          main.style.opacity = "";
        }, 4000);
      }
      router.replace(`${pathname}?${restored}`, { scroll: false });
      return true;
    };

    if (!apply() && main) {
      observer = new MutationObserver(() => {
        if (apply()) observer?.disconnect();
      });
      observer.observe(main, { childList: true, subtree: true });
      giveUp = setTimeout(() => observer?.disconnect(), 5000);
    }
    return () => {
      observer?.disconnect();
      if (giveUp) clearTimeout(giveUp);
      if (unDim) clearTimeout(unDim);
    };
  }, [pathname, search, userId, router]);

  return <Fragment key={remountKey}>{children}</Fragment>;
}
