import content from "@/content/contact.json";
import { uiStringsFor } from "@/lib/ui-strings";
import { Prose, SectionBody } from "@/components/site/Prose";
import type { PageSection } from "@/lib/content";
import { BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { ContactForm } from "./ContactForm";

const ui = uiStringsFor("en");

export default function ContactPage() {
  return (
    <SiteChrome config={config} path="/contact/">
      <div className="page contact-page">
        <div className="page-intro">
          <h1>{content.h1}</h1>
          <p className="page-lede"><Prose text={content.heroText} /></p>
        </div>
        <div className="contact-grid">
          <ContactForm />
          <div className="contact-side">
            {content.sections.map((s) => (
              <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`}>{s.title}</h2>
                <SectionBody section={s as PageSection} />
              </section>
            ))}
          </div>
        </div>
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
