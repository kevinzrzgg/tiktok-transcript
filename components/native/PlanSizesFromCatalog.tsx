"use client";

import { useEffect, useState } from "react";
import PlanSizes, { type PlanSizeRow } from "./PlanSizes.tsx";
import { uiStringsFor } from "@/lib/ui-strings";

type CatalogPlan = {
  id: string;
  name?: string;
  amount?: number;
  period?: string;
  minutes?: number;
  intro?: number | null;
};

const fill = (t: string, values: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

/** The upgrade list on this page. Prices come from GET /api/pay/plan (the payment catalog), never from copy. */
export default function PlanSizesFromCatalog({
  buyLabel,
  groupLabel,
  name,
}: {
  buyLabel: string;
  groupLabel: string;
  name: string;
}) {
  const ui = uiStringsFor("en");
  const [rows, setRows] = useState<PlanSizeRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/pay/plan")
      .then((r) => r.json())
      .then((body: { plans?: CatalogPlan[] }) => {
        if (cancelled || !Array.isArray(body?.plans)) return;
        const wanted = ["creator", "studio", "pack-100"];
        const next = wanted
          .map((id) => body.plans?.find((p) => p.id === id))
          .filter((p): p is CatalogPlan => Boolean(p && typeof p.amount === "number" && p.minutes))
          .map((p) => {
            const minutes = String(p.minutes);
            const price = p.period === "once"
              ? `$${p.amount} once`
              : p.intro != null
                ? `$${p.intro} first month, then $${p.amount} a month`
                : `$${p.amount} a month`;
            const per = (p.amount! / p.minutes!).toFixed(3).replace(/0$/, "");
            return {
              tier: p.id,
              label: p.period === "once" ? ui.planOnce : ui.planMonthly,
              minutes: p.period === "once" ? fill(ui.planMinutesOnce, { minutes }) : fill(ui.planMinutesMonth, { minutes }),
              price,
              perMinute: fill(ui.planPerMinute, { price: `$${per}` }),
            };
          });
        if (next.length) setRows(next);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [ui.planMinutesMonth, ui.planMinutesOnce, ui.planMonthly, ui.planOnce, ui.planPerMinute]);

  if (!rows) return null;
  return <PlanSizes rows={rows} buyLabel={buyLabel} groupLabel={groupLabel} name={name} />;
}
