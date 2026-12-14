"use client";

import { useState } from "react";

/** One size a tier is sold in: its tier id, the label a visitor picks by,
 * the minutes, the price and the price a video minute. */
export type PlanSizeRow = {
  tier: string;
  label: string;
  minutes: string;
  price: string;
  perMinute: string;
  /** The change the visitor feels first, in their words; specs sit in small print under it. */
  benefit?: string;
  note?: string;
  /** Intro offer: the deal figure is the large price; renewal is secondary. */
  intro?: { amount: string; badge: string; then: string; regular: string };
};

/** A column's sizes as a vertical list of radios, with one buy button that
 * follows the row the visitor picked. */
export default function PlanSizes({
  rows,
  buyLabel,
  groupLabel,
  name,
}: {
  rows: PlanSizeRow[];
  buyLabel: string;
  groupLabel: string;
  name: string;
}) {
  const [selected, setSelected] = useState(rows[0]?.tier ?? "");
  // The contract price leads on the button. The entry offer is said once on the
  // page — the deal figure is the picked card's lead, right above this button —
  // so the button carries the plan name (finding: one price per plan on the page).
  const chosen = rows.find((r) => r.tier === selected);
  const ctaLabel = chosen?.intro
    ? buyLabel
    : chosen
      ? `${buyLabel} — ${chosen.price}`
      : buyLabel;
  return (
    <div className="plan-sizes">
      <ul className="plan-size-list" role="radiogroup" aria-label={groupLabel}>
        {rows.map((r) => (
          <li key={r.tier} className="plan-size-item">
            <label className={"plan-size-row" + (selected === r.tier ? " is-selected" : "")}>
              <input
                type="radio"
                name={name}
                value={r.tier}
                checked={selected === r.tier}
                onChange={() => setSelected(r.tier)}
                data-shipsite-plan-option
                data-product={r.tier}
              />
              <span className="plan-size-main">
                {r.benefit ? <span className="plan-size-benefit">{r.benefit}</span> : null}
                <span className="plan-size-specs">
                  <strong>{r.label}</strong> · {r.minutes}
                  {r.intro ? null : <> · {r.price} · {r.perMinute}</>}
                </span>
                {r.intro ? (
                  <span className="plan-intro">
                    <span className="plan-intro-figure">
                      <span className="plan-intro-amount">{r.intro.amount}</span>
                      <span className="plan-intro-badge">{r.intro.badge}</span>
                    </span>
                    <span className="plan-intro-then">
                      {r.intro.then} <s className="plan-intro-regular">{r.intro.regular}</s> a month
                    </span>
                    <span className="plan-intro-rate">{r.perMinute}</span>
                  </span>
                ) : null}
              </span>
              {r.note ? <span className="plan-size-note">{r.note}</span> : null}
            </label>
          </li>
        ))}
      </ul>
      <a className="plan-cta" data-shipsite-checkout data-product={selected} data-shipsite-cta="" data-shipsite-moment="page" data-shipsite-reason="choose-plan" data-shipsite-offer={selected === "pro" ? "pro-intro" : "none"} href={`/api/pay/checkout?plan=${selected}`}>
        {ctaLabel}
      </a>
    </div>
  );
}
