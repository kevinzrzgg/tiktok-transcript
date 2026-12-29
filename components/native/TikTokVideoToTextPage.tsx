import { siteConfig as config } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { PageIntro, PageIntroLede, PageCtas, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import TranscriptTool from "./TranscriptTool.tsx";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import PlanSizesFromCatalog from "./PlanSizesFromCatalog.tsx";

const baseUi = uiStringsFor("en");
// Route-specific control wording: this page's tool takes the video the visitor
// saved from TikTok, so the drop zone says so. The home page keeps its own wording.
const ui = {
  ...baseUi,
  toolDropTitle: "Drop the saved TikTok video here",
  toolFilePicker: "Choose the TikTok video you saved, to transcribe it here",
};

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/", "/toktranscript/", "/tiktok-script-extractor/", "/how-to-get-tiktok-transcript/", "/pricing/", "/methodology/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// H1, one short hint, then the saved-video drop tool; the answers read below it.
export default function TikTokVideoToTextPage({ content }: { content: PageContent }) {
  const sections = content.sections ?? [];
  const plans = sections.find((s) => s.id === "plans");
  const sellable = config.publicSalesAllowed !== false;
  return (
    <SiteChrome config={config} path="/tiktok-video-to-text/">
    <div className="page doc-page">
      <PageIntro content={content} introOnly />
      {/* TranscriptTool carries the page's #tool anchor and its own h2 — no repeated drop prompt. */}
      <TranscriptTool ui={ui} language="en" />
      {/* Tool-first: the page's words and CTA links sit under the tool, not above it. */}
      <PageIntroLede content={content} />
      <PageCtas ctas={content.ctas} path="/tiktok-video-to-text/" />
      <DocBody
        sections={sections}
        extra={plans && sellable ? {
          plans: (
            <PlanSizesFromCatalog buyLabel={`${ui.planChoose} a plan`} groupLabel={plans.title} name="video-to-text-plan" />
          ),
        } : undefined}
      />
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
