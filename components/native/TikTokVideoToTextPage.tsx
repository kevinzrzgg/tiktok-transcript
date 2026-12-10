import content from "@/content/tiktok-video-to-text.json";
import config from "@/lib/site-config.json";
import type { SiteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { SectionBody } from "@/components/site/Prose";
import TranscriptTool from "./TranscriptTool.tsx";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/", "/how-to-get-tiktok-transcript/", "/pricing/", "/methodology/"]
  .map((href) => ({ href, route: (config as SiteConfig).routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// The page's words are the content's; the working tool is the home page's own TranscriptTool.
export default function TikTokVideoToTextPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = page.sections ?? [];
  const tool = sections.find((s) => s.id === "tool");
  const rest = sections.filter((s) => s.id !== "tool");
  return (
    <div className="page doc-page">
      <PageIntro content={page} />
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
      <DocBody sections={rest} />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
      <BackToTool line={ui.closingLineOwn}>{ui.closingAction}</BackToTool>
      <nav className="ss-container" aria-label="Related pages">
        <ul className="tt-export">
          {related.map(({ href, route: r }) => (
            <li key={href}>
              <a href={href}>{r?.navLabel ?? href}</a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
