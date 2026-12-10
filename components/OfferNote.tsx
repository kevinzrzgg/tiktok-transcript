"use client";

// The trust line beside an offer: the refund and cancellation terms exactly as
// content/refunds.json and content/terms.json state them, linked to /refunds/,
// and the last 7 days' real result count. The count comes only from the site's
// own tally (GET /api/_site/results-count, rows of the "result" event the tool
// posts when a transcript finishes). While the tally is missing or 0 this shows
// "No results counted yet": never a number nobody counted.
import { useEffect, useState } from "react";

const REFUND_TEXT =
  "Cancel any time: cancelling stops the next charge and keeps your minutes to the end of the period you paid for. Minutes already delivered are not refunded. A duplicate or mistaken charge, and a paid period in which the cloud transcript did not work at all, are refunded after review.";

const NONE = "No results counted yet";

export function RefundLine() {
  return (
    <p className="offer-note" data-offer-note="refunds">
      {REFUND_TEXT} See <a href="/refunds/">refunds and cancellations</a>.
    </p>
  );
}

export function ResultsCount() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/_site/results-count", { signal: ctrl.signal, headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const n = data && data.last7Days;
        setCount(typeof n === "number" && n > 0 ? Math.floor(n) : null);
      })
      .catch(() => setCount(null));
    return () => ctrl.abort();
  }, []);
  return (
    <p className="offer-note" data-results-count={count ?? "none"}>
      {count === null ? NONE : `${count.toLocaleString("en-US")} transcript${count === 1 ? "" : "s"} finished in the last 7 days.`}
    </p>
  );
}

export function OfferNote() {
  return (
    <div className="offer-notes" role="group" aria-label="Refunds, cancellation and this week's results">
      <RefundLine />
      <ResultsCount />
    </div>
  );
}
