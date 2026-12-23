import content from "@/content/script-extractor.json";
import { siteConfig as config } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { PageIntro, PageIntroLede, PageCtas, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import TranscriptTool from "./TranscriptTool.tsx";

// This page's own wording for the shared tool's result heading and its
// "More options" section: the timestamped script text and the TXT/SRT/VTT
// exports, not the generic labels the home page uses.
const base = uiStringsFor("en");
const ui = {
  ...base,
  resultTitle: base.extractorResultTitle,
  toolMoreLabel: base.extractorMoreLabel,
  toolMoreBody: base.extractorMoreBody,
};

// PageCtas and the lede live in DocPage now (shared with the other tool page).

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/tiktok-video-to-text/", "/how-to-get-tiktok-transcript/", "/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// A tool variant of the home page's extractor: the same TranscriptTool, the
// page's own words around it. The frozen copy promises the tool on this page
// ("drop the file in below"), so it sits under the intro, above the sections.
export default function TikTokScriptExtractorPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = (page.sections ?? []) as unknown as PageSection[];
  return (
    <SiteChrome config={config} path="/tiktok-script-extractor/">
    <div className="page doc-page">
      <PageIntro content={page} introOnly />
      {/* TranscriptTool carries the page's #tool anchor itself. */}
      <TranscriptTool ui={ui} language="en" />
      {/* Tool-first: the page's words and CTA links sit under the tool, not above it. */}
      <PageIntroLede content={page} />
      <PageCtas ctas={page.ctas} path="/tiktok-script-extractor/" />
      <DocBody sections={sections} />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
      <BackToTool line={ui.closingLineOwn}>{ui.extractorClosingAction}</BackToTool>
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
