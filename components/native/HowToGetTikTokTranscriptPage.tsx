import content from "@/content/how-to-get-tiktok-transcript.json";
import config from "@/lib/site-config.json";
import type { SiteConfig } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

// Neighbours the reader needs next: labels come from the routes' own nav copy.
const related = ["/", "/tiktok-video-to-text/", "/methodology/"]
  .map((href) => ({ href, route: (config as SiteConfig).routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

// A guide, not a tool: the reader's step ends at the free tool on the home page.
export default function HowToGetTikTokTranscriptPage({ content: c }: { content?: PageContent }) {
  const page = (c ?? (content as unknown)) as PageContent;
  const sections = (page.sections ?? []) as unknown as PageSection[];
  return (
    <div className="page doc-page">
      <PageIntro content={page} />
      <DocBody sections={sections} />
      {page.faq?.length ? <FaqList faq={page.faq} /> : null}
      <BackToTool line={ui.closingLineHome}>{ui.closingAction}</BackToTool>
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
