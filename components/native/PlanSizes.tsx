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
  /** Full spec line used in place of the "minutes · perMinute" template when
   * the allowance is already said on the card and the spec line says something
   * new instead (an example, a limit). */
  spec?: string;
  /** The change the visitor feels first, in their words; specs sit in small print under it. */
  benefit?: string;
  note?: string;
  /** Intro offer: the deal figure is the large price; renewal is secondary. */
  intro?: { amount: string; badge: string; then: string; regular: string };
  /** The yearly saving over monthly, shown as a badge beside the annual price ("Save ~17%"). */
  save?: string;
  /** Short price for the buy button when the full price line is long ("$90 a year"). */
  ctaPrice?: string;
};

/** A column's sizes. variant "period" renders the Monthly/Annual choice as a
 * pill-style toggle switch on the card (owner's reference design): one toggle
 * per card, default Monthly, and the buy button follows the picked period —
 * its plan id, offer and href all switch with it. variant "list" keeps the
 * vertical radio list (tiers that are not periods of one plan). */
export default function PlanSizes({
  rows,
  buyLabel,
  groupLabel,
  name,
  variant = "list",
}: {
  rows: PlanSizeRow[];
  buyLabel: string;
  groupLabel: string;
  name: string;
  variant?: "list" | "period";
}) {
  const [selected, setSelected] = useState(rows[0]?.tier ?? "");
  // The contract price leads on the button. The entry offer is said once on the
  // page — the deal figure is the picked card's lead, right above this button —
  // so the button carries the plan name (finding: one price per plan on the page).
  const chosen = rows.find((r) => r.tier === selected);
  const ctaPrice = chosen?.ctaPrice ?? chosen?.price;
  const ctaLabel = chosen?.intro
    ? buyLabel
    : chosen
      ? `${buyLabel} — ${ctaPrice}`
      : buyLabel;
  return (
    <div className="plan-sizes">
      {variant === "period" ? (
        <>
          {rows.length > 1 ? (
            <div className="plan-period" role="radiogroup" aria-label={groupLabel}>
              {rows.map((r) => (
                <label key={r.tier} className={"plan-period-pill" + (selected === r.tier ? " is-selected" : "")}>
                  <input
                    type="radio"
                    name={name}
                    id={`${name}-${r.tier}`}
                    value={r.tier}
                    checked={selected === r.tier}
                    onChange={() => setSelected(r.tier)}
                    data-shipsite-plan-option
                    data-product={r.tier}
                  />
                  <span className="plan-period-label">{r.label}</span>
                </label>
              ))}
            </div>
          ) : null}
          {chosen ? (
            <div className="plan-period-detail">
              {chosen.benefit ? <p className="plan-size-benefit">{chosen.benefit}</p> : null}
              {chosen.intro ? (
                <p className="plan-intro">
                  <span className="plan-intro-figure">
                    <span className="plan-intro-amount">{chosen.intro.amount}</span>
                    <span className="plan-intro-badge">{chosen.intro.badge}</span>
                  </span>
                  <span className="plan-intro-then">
                    {chosen.intro.then} <s className="plan-intro-regular">{chosen.intro.regular}</s> a month
                  </span>
                </p>
              ) : (
                <p className="plan-price-line">
                  <span className="plan-price-main">{chosen.price}</span>
                  {chosen.save ? <span className="plan-price-save">{chosen.save}</span> : null}
                </p>
              )}
              <p className="plan-size-specs">
                <strong>{chosen.label}</strong> · {chosen.spec ?? <>{chosen.minutes} · {chosen.perMinute}</>}
              </p>
              {rows.length > 1
                ? rows
                    .filter((r) => r.tier !== selected)
                    .map((r) => (
                      <label
                        key={r.tier}
                        className="plan-size-specs plan-period-alt"
                        htmlFor={`${name}-${r.tier}`}
                      >
                        <strong>{r.label}</strong> ·{" "}
                        {r.spec ? <>{r.price} · {r.spec}</> : <>{r.minutes} · {r.price} · {r.perMinute}</>}
                      </label>
                    ))
                : null}
              {chosen.note ? <p className="plan-size-note">{chosen.note}</p> : null}
            </div>
          ) : null}
        </>
      ) : (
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
      )}
      <a className="plan-cta" data-shipsite-checkout data-product={selected} data-shipsite-cta="" data-shipsite-moment="page" data-shipsite-reason="choose-plan" data-shipsite-offer={selected === "creator" ? "creator-intro" : "none"} href={`/api/pay/checkout?plan=${selected}`}>
        {ctaLabel}
      </a>
    </div>
  );
}
