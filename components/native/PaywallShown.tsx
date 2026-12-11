"use client";

import { useEffect, useRef } from "react";
import { track } from "@/lib/shipsite-events";

/**
 * Records paywall_shown once the offer is on the page, including the reason the card names.
 * The measurement kit scans [data-shipsite-paywall] but does not keep reason (that file is rewritten
 * on every build). This is the site's own record of the same step.
 */
export function PaywallShown({ moment, reason, offer }: { moment: string; reason: string; offer: string }) {
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    track("paywall_shown", { moment, reason, offer });
  }, [moment, reason, offer]);
  return null;
}
