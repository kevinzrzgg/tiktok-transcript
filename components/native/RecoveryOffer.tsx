"use client";

import { useEffect, useState } from "react";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";
import { track } from "@/lib/shipsite-events";
import config from "@/lib/site-config.json";

/**
 * Checkout recovery (owner, conversion check step 8): a visitor who opened a plan's checkout and
 * did not pay gets that same plan back once, on a page they return to. The Worker remembers the
 * abandoned plan in the readable `tt_left_plan` cookie when /api/pay/checkout opens, and clears it
 * on /api/pay/return when the payment completes, so a buyer never sees the ask.
 *
 * Consent: the card offers, it never redirects; "No thanks" clears the remember-cookie and the
 * visitor is not asked again. Shown once per abandoned plan (`tt_recovered` records the ask even
 * if the visitor leaves without answering). No fabricated urgency: the prices and terms here are
 * the same figures the pricing page and checkout charge.
 */

const ASKED_KEY = "tt_recovery_asked";

type RecoveryPlan = {
  name: string;
  title: string;
  offer: PaywallOffer;
  bullets: string[];
};

// Same figures as backend/api.mjs TIERS / INTRO and content/pricing.json.
const PLANS: Record<string, RecoveryPlan> = {
  creator: {
    name: "Creator",
    title: "Finish your Creator checkout",
    offer: {
      id: "creator-recovery",
      tierId: "creator",
      button: "Finish Creator checkout — $2.49 first month",
      terms: "then $9 a month",
      href: "/api/pay/checkout?plan=creator",
    },
    bullets: [
      "Cloud transcription returns in about a minute, past the free on-device 10-minute cap",
      "400 cloud audio minutes a month",
    ],
  },
  "creator-annual": {
    name: "Creator yearly",
    title: "Finish your Creator yearly checkout",
    offer: {
      id: "creator-annual-recovery",
      tierId: "creator-annual",
      button: "Finish Creator yearly checkout — $90 a year",
      terms: null,
      href: "/api/pay/checkout?plan=creator-annual",
    },
    bullets: [
      "Everything Creator monthly includes, at $7.50 a month billed yearly",
      "400 cloud audio minutes a month",
    ],
  },
  studio: {
    name: "Studio",
    title: "Finish your Studio checkout",
    offer: {
      id: "studio-recovery",
      tierId: "studio",
      button: "Finish Studio checkout — $19 a month",
      terms: null,
      href: "/api/pay/checkout?plan=studio",
    },
    bullets: [
      "1200 cloud audio minutes a month, about $0.02 a minute",
      "Ten files per batch upload for the weeks everything comes at once",
    ],
  },
  "studio-annual": {
    name: "Studio yearly",
    title: "Finish your Studio yearly checkout",
    offer: {
      id: "studio-annual-recovery",
      tierId: "studio-annual",
      button: "Finish Studio yearly checkout — $190 a year",
      terms: null,
      href: "/api/pay/checkout?plan=studio-annual",
    },
    bullets: [
      "Everything Studio monthly includes, at $15.83 a month billed yearly",
      "1200 cloud audio minutes a month",
    ],
  },
  "pack-100": {
    name: "100-minute pack",
    title: "Finish your pack checkout",
    offer: {
      id: "pack-100-recovery",
      tierId: "pack-100",
      button: "Finish checkout — $4.90 once",
      terms: null,
      href: "/api/pay/checkout?plan=pack-100",
    },
    bullets: [
      "100 cloud audio minutes that never expire",
      "One payment of $4.90, no subscription",
    ],
  },
};

/** Asked-once memory: a tier this browser was already shown, in localStorage (no cookie access). */
function readAsked(): string[] {
  try {
    const raw = window.localStorage.getItem(ASKED_KEY);
    return raw ? (JSON.parse(raw) as unknown[]).filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function rememberAsked(tier: string): void {
  try {
    window.localStorage.setItem(ASKED_KEY, JSON.stringify([...new Set([...readAsked(), tier])]));
  } catch {
    /* no storage access */
  }
}

export default function RecoveryOffer() {
  const [plan, setPlan] = useState<RecoveryPlan | null>(null);

  useEffect(() => {
    if (config.publicSalesAllowed === false) return;
    let alive = true;
    // The Worker answers which plan's checkout this browser opened without paying
    // (the tt_left_plan cookie, read and cleared server-side only).
    fetch("/api/pay/left-plan", { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plan: string | null } | null) => {
        if (!alive || !data?.plan) return;
        const candidate = PLANS[data.plan];
        if (!candidate) return;
        if (readAsked().includes(data.plan)) return; // already asked once for this plan
        setPlan(candidate);
        rememberAsked(data.plan);
        track("recovery_shown", { plan: data.plan, offer: candidate.offer.id });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!plan) return null;
  const decline = () => {
    // Consent honoured: clear the remember-cookie server-side; never asked again for it.
    fetch("/api/pay/left-plan", { method: "POST", keepalive: true }).catch(() => {});
    setPlan(null);
    track("recovery_declined", { plan: plan.offer.tierId });
  };
  return (
    <aside className="ss-recovery" data-shipsite-recovery={plan.offer.tierId}>
      <OfferCard
        moment="return"
        offer={plan.offer}
        title={plan.title}
        bullets={plan.bullets}
        workaround="Your free on-device transcription still works anytime."
      />
      <button type="button" className="ss-recovery-dismiss" onClick={decline}>
        No thanks — don&apos;t ask again
      </button>
    </aside>
  );
}
