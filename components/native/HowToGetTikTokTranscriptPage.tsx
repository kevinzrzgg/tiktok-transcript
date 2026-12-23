import content from "@/content/how-to-get-tiktok-transcript.json";
import { siteConfig as config } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import type { ReactNode } from "react";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

function GuideCtas({ ctas }: { ctas?: { label: string; href: string; primary?: boolean }[] }): ReactNode {
  if (!ctas?.length) return null;
  return (
    <p className="ss-container page-actions">
      {ctas.map((cta) => (
        <a key={cta.href + cta.label} className={cta.primary ? "btn btn-primary" : "btn"} href={cta.href}>
          {cta.label}
        </a>
      ))}
    </p>
  );
}

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/", "/tiktok-video-text-copy/", "/tiktok-script-extractor/", "/tiktok-video-to-text/", "/methodology/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// A guide, not a tool: the reader's step ends at the free tool on the home page.
export default function HowToGetTikTokTranscriptPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = (page.sections ?? []) as unknown as PageSection[];
  return (
    <SiteChrome config={config} path="/how-to-get-tiktok-transcript/">
    <div className="page doc-page">
      <PageIntro content={page} />
      <GuideCtas ctas={page.ctas} />
      <DocBody sections={sections} />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
      <BackToTool line={ui.closingLineHome}>{ui.closingAction}</BackToTool>
      <nav className="related-pages" aria-label="Related pages">
        <ul className="tt-export">
          {related.map(({ href, route: r }) => (
            <li key={href}>
              <a href={href}>{r?.navLabel ?? href}</a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
    </SiteChrome>
  );
}
