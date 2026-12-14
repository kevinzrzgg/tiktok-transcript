"use client";

// The paid funnel's client-side events and the one-time abandoned-checkout prompt
// (owner requests: every checkout open, payment error and required sign-in recorded;
// a visitor who leaves before paying is offered their plan back once, from local
// storage, with no account needed and no repeat nagging).
// - checkout_open — every click on a buy/checkout control (a[data-shipsite-checkout]).
// - checkout_auth_required — the click needs Google sign-in first (signed out, sign-in ready).
// - checkout_error — the buyer came back from the hosted checkout with ?checkout=failed.
// - price_view — a page with prices showed (pricing page; offer cards elsewhere).
// - first_paid_use — the tool first runs after the purchase (TranscriptTool reads tt-first-paid).
// The resume record {tier, period, href, at} powers the "Continue your plan" prompt:
// shown once per abandonment, then marked seen until the visitor abandons a new checkout.
import { useEffect, useState } from "react";
import { track } from "@/lib/shipsite-events";

const RESUME = "tt-resume";
const SEEN = "tt-resume-seen";
const FIRST_PAID = "tt-first-paid";

type Resume = { tier: string; period: string; href: string; at: number };

// The contract's own numbers; the prompt never invents a price.
const TIER_LABELS: Record<string, { name: string; price: string }> = {
  pro: { name: "Pro", price: "$1.29 first month, then $9 a month" },
  "pro-annual": { name: "Pro (yearly)", price: "$90 a year" },
  studio: { name: "Studio", price: "$19 a month" },
  "studio-annual": { name: "Studio (yearly)", price: "$240 a year" },
  "pack-120": { name: "120 cloud minutes", price: "$12 once" },
};

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function periodFor(tier: string) {
  return /annual/.test(tier) ? "year" : /pack/.test(tier) ? "once" : "month";
}

export default function CheckoutTracking() {
  // null while unknown, so the banner never flashes on the first paint.
  const [resume, setResume] = useState<Resume | null>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    let authReady = false;
    let signedIn = false;
    let warned = false;

    // Sign-in state, read once: the checkout needs Google sign-in first for a signed-out
    // visitor when the connection is ready (the Worker 302s to /api/auth/google/start).
    fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: { ready?: boolean } | null) => { authReady = Boolean(cfg?.ready); })
      .catch(() => undefined);
    fetch("/api/auth/me", { headers: { Accept: "application/json" } })
      .then((r) => { if (!r.ok) throw new Error("me"); return r.json(); })
      .then((me: unknown) => { signedIn = Boolean((me as { account?: unknown; id?: unknown })?.account ?? (me as { id?: unknown })?.id); })
      .catch(() => undefined);

    const params = new URLSearchParams(window.location.search);

    // Back from the hosted checkout, paid: drop the resume (nothing left to recover),
    // hand the plan to the tool so its first run can report first_paid_use.
    if (params.get("paid") === "1") {
      const done = readJSON<Resume>(RESUME);
      try { localStorage.removeItem(RESUME); localStorage.removeItem(SEEN); } catch { /* private mode */ }
      if (done?.tier) {
        try { localStorage.setItem(FIRST_PAID, JSON.stringify({ plan: done.tier })); } catch { /* private mode */ }
      }
      return;
    }
    // Back from the hosted checkout, payment failed: keep the resume, report the error.
    if (params.get("checkout") === "failed") {
      const left = readJSON<Resume>(RESUME);
      track("checkout_error", { plan: left?.tier ?? "unknown", period: left?.period ?? "unknown" });
      warned = true;
    }
    if (params.get("checkout") === "auth" && !warned) {
      const left = readJSON<Resume>(RESUME);
      track("checkout_auth_required", { plan: left?.tier ?? "unknown", period: left?.period ?? "unknown" });
      warned = true;
    }

    // Prices shown on the pricing page (once per load).
    if (window.location.pathname.startsWith("/pricing")) track("price_view", { where: "pricing" });

    const onClick = (event: MouseEvent) => {
      const el = (event.target as HTMLElement | null)?.closest?.(
        "a[data-shipsite-checkout], a[href*='/api/pay/checkout']",
      ) as HTMLAnchorElement | null;
      if (!el) return;
      let tier = "pro";
      try {
        tier = new URL(el.getAttribute("href") ?? "", window.location.origin).searchParams.get("plan") ?? "pro";
      } catch { /* keep the default tier */ }
      const period = periodFor(tier);
      track("checkout_open", { plan: tier, period });
      // A new abandonment may prompt again; the seen flag belongs to one abandonment.
      try {
        localStorage.setItem(RESUME, JSON.stringify({ tier, period, href: el.getAttribute("href") ?? "", at: Date.now() } satisfies Resume));
        localStorage.removeItem(SEEN);
      } catch { /* private mode */ }
      if (authReady && !signedIn) track("checkout_auth_required", { plan: tier, period });
    };
    document.addEventListener("click", onClick, true);

    // The one-time prompt: only on a return visit with an unfinished checkout, only once.
    const left = readJSON<Resume>(RESUME);
    if (left?.href) {
      let seen = false;
      try { seen = localStorage.getItem(SEEN) === "1"; } catch { /* private mode */ }
      if (!seen) {
        setResume(left);
        setShow(true);
        try { localStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
      }
    }
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  if (!show || !resume) return null;
  const label = TIER_LABELS[resume.tier];
  return (
    <aside className="ss-resume" role="status">
      <p>
        <strong>Continue your {label?.name ?? resume.tier} plan</strong>
        <span> — {label?.price ?? "your plan is waiting"}.</span>
      </p>
      <a className="ss-primary" href={resume.href}>Continue checkout</a>
      <button type="button" className="ss-resume-close" aria-label="Dismiss the continue-checkout prompt" onClick={() => setShow(false)}>×</button>
    </aside>
  );
}
