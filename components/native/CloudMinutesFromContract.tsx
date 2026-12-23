"use client";

import { useEffect, useState } from "react";

type CatalogPlan = {
  id: string;
  amount?: number;
  period?: string;
  minutes?: number;
  intro?: number | null;
};

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/**
 * The cloud-minute figures on the home page, rendered from GET /api/pay/plan
 * (the payment catalog) — never written into copy. Renders nothing until the
 * catalog answers, so the page never shows a price the plan contract does not set.
 */
export default function CloudMinutesFromContract() {
  const [lines, setLines] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/pay/plan")
      .then((r) => r.json())
      .then((body: { plans?: CatalogPlan[] }) => {
        if (cancelled || !Array.isArray(body?.plans)) return;
        const next = ["creator", "pack-100"]
          .map((id) => body.plans?.find((p) => p.id === id))
          .filter((p): p is CatalogPlan => Boolean(p && typeof p.amount === "number" && typeof p.minutes === "number"))
          .map((p) => {
            const price = p.period === "once"
              ? `${money(p.amount!)} once`
              : p.intro != null
                ? `${money(p.intro)} first month, then ${money(p.amount!)} a month`
                : `${money(p.amount!)} a month`;
            const label = p.period === "once" ? "One-off pack" : "Creator subscription";
            return `${label}: ${p.minutes} cloud minutes — ${price}`;
          });
        if (next.length) setLines(next);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!lines) return null;
  return (
    <div className="offer-notes" role="group" aria-label="Cloud minutes and their prices, from the plan catalog">
      {lines.map((line, i) => <p className="offer-note" key={i}>{line}</p>)}
      <p className="offer-note">
        Prices are charged at checkout; the <a href="/pricing/">pricing page</a> lists every plan.
      </p>
    </div>
  );
}
