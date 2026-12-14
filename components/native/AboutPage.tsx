import content from "@/content/about.json";
import { PageIntro, BackToTool } from "@/components/site/DocPage";
import { SectionBody } from "@/components/site/Prose";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

export default function AboutPage() {
  return (
    <SiteChrome config={config} path="/about/">
      <div className="page">
        <PageIntro content={content} />
        <div className="about-grid">
          {content.sections.map((s) => (
            <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{s.title}</h2>
              <SectionBody section={s} />
            </section>
          ))}
        </div>
        <BackToTool>{uiStringsFor("en").closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
