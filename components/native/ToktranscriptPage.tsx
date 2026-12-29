import { siteConfig as config } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { PageIntro, PageIntroLede, PageCtas, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import TranscriptTool from "./TranscriptTool.tsx";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";

const baseUi = uiStringsFor("en");
// Route-specific control wording, as on the other saved-file tool page: this
// page's tool takes the video the visitor saved from TikTok.
const ui = {
  ...baseUi,
  toolDropTitle: "Drop the saved TikTok video here",
  toolFilePicker: "Choose the TikTok video you saved, to transcribe it here",
};

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/tiktok-video-to-text/", "/tiktok-script-extractor/", "/how-to-get-tiktok-transcript/", "/methodology/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// Tool-first, same family as /tiktok-video-to-text/: h1, the on-device tool,
// then this page's own words and CTA links under it.
export default function ToktranscriptPage({ content }: { content: PageContent }) {
  const sections = content.sections ?? [];
  return (
    <SiteChrome config={config} path="/toktranscript/">
    <div className="page doc-page">
      <PageIntro content={content} introOnly />
      {/* TranscriptTool carries the page's #tool anchor and its own h2. */}
      <TranscriptTool ui={ui} language="en" />
      <PageIntroLede content={content} />
      <PageCtas ctas={content.ctas} path="/toktranscript/" />
      <DocBody sections={sections} />
      {content.faq?.length ? <FaqList faq={content.faq} /> : null}
      <BackToTool line={ui.closingLineOwn}>{ui.closingAction}</BackToTool>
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
