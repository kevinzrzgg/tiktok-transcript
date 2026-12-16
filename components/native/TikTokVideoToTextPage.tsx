import content from "@/content/tiktok-video-to-text.json";
import { siteConfig as config } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { SectionBody } from "@/components/site/Prose";
import TranscriptTool from "./TranscriptTool.tsx";
import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import PlanSizesFromCatalog from "./PlanSizesFromCatalog.tsx";

const ui = uiStringsFor("en");
const fill = (t: string, values: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/", "/tiktok-script-extractor/", "/how-to-get-tiktok-transcript/", "/pricing/", "/methodology/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// The page's words are the content's; the working tool is the home page's own TranscriptTool.
export default function TikTokVideoToTextPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = page.sections ?? [];
  const leadIds = new Set(["what-transcribe-means", "save-then-transcribe"]);
  const afterToolIds = ["timestamped-lines", "longer-than-10"];
  const lead = sections.filter((s) => leadIds.has(s.id));
  const tool = sections.find((s) => s.id === "tool");
  const afterTool = afterToolIds
    .map((id) => sections.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const plans = sections.find((s) => s.id === "plans");
  const rest = sections.filter((s) => s.id !== "tool" && !leadIds.has(s.id) && !afterToolIds.includes(s.id));
  const sellable = config.publicSalesAllowed !== false;
  return (
    <SiteChrome config={config} path="/tiktok-video-to-text/">
    <div className="page doc-page">
      <PageIntro content={page} />
      {lead.map((section) => (
        <section key={section.id} className="ss-section" aria-labelledby={`${section.id}-h`}>
          <div className="ss-container">
            <h2 id={`${section.id}-h`}>{section.title}</h2>
            <SectionBody section={section} />
          </div>
        </section>
      ))}
      {tool ? (
        <section className="ss-section" aria-labelledby="tool-h">
          <div className="ss-container">
            <h2 id="tool-h">{tool.title}</h2>
            <SectionBody section={tool} />
          </div>
          {/* TranscriptTool carries the page's #tool anchor itself. */}
          <TranscriptTool ui={ui} language="en" />
        </section>
      ) : null}
      {afterTool.map((section) => (
        <section key={section.id} className="ss-section" aria-labelledby={`${section.id}-h`}>
          <div className="ss-container">
            <h2 id={`${section.id}-h`}>{section.title}</h2>
            <SectionBody section={section} />
          </div>
        </section>
      ))}
      <DocBody
        sections={rest}
        extra={plans && sellable ? {
          plans: (
            <PlanSizesFromCatalog buyLabel={`${ui.planChoose} a plan`} groupLabel={plans.title} name="video-to-text-plan" />
          ),
        } : undefined}
      />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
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
