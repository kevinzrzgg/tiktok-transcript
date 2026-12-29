import content from "@/content/script-extractor.json";
import { siteConfig as config } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { PageIntro, PageIntroLede, PageCtas, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

// PageCtas and the lede live in DocPage now (shared with the other tool page).

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/tiktok-video-to-text/", "/toktranscript/", "/how-to-get-tiktok-transcript/", "/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// The guide teaches the task; the working tool lives in one place, on the
// transcript tool page (/). The lede and the CTA links hand the reader over
// there as soon as they are ready to try.
export default function TikTokScriptExtractorPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = (page.sections ?? []) as unknown as PageSection[];
  return (
    <SiteChrome config={config} path="/tiktok-script-extractor/">
    <div className="page doc-page">
      <PageIntro content={page} introOnly />
      <PageIntroLede content={page} />
      <PageCtas ctas={page.ctas} path="/tiktok-script-extractor/" />
      <DocBody sections={sections} />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
      <BackToTool line={ui.closingLineHome} href="/">{ui.extractorClosingAction}</BackToTool>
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
