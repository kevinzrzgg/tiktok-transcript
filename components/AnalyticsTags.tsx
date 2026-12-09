"use client";

// The owner's measurement tags, rendered from lib/site-config.json
// (analyticsTags) on the production build only; a preview loads none of
// them. Each vendor's bootstrap is ordinary code here, and its script
// element is appended to document.head. Nothing renders.
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type TagWindow = Window & {
  dataLayer?: Record<string, unknown>[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[][] };
};

function appendScript(src: string, attrs: Record<string, string> = {}) {
  const s = document.createElement("script");
  s.src = src;
  s.async = true;
  for (const [name, value] of Object.entries(attrs)) s.setAttribute(name, value);
  document.head.appendChild(s);
}

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    if (tags.ga4) {
      const w = window as TagWindow;
      const dl: Record<string, unknown>[] = (w.dataLayer = w.dataLayer || []);
      w.gtag = function () {
        dl.push(arguments as unknown as Record<string, unknown>);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }
    if (tags.clarity) {
      const w = window as TagWindow;
      w.clarity =
        w.clarity ||
        function () {
          (w.clarity!.q = w.clarity!.q || []).push(arguments as unknown as unknown[]);
        };
      appendScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }
    if (tags.gtm) {
      const w = window as TagWindow;
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }
    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }
    if (tags.plausible?.src) {
      appendScript(tags.plausible.src, { "data-domain": tags.plausible.domain });
    }
  }, []);

  return null;
}
