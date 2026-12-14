import content from "@/content/refund.json";
import { BackToTool, FaqBlock } from "@/components/site/DocPage";
import { Prose } from "@/components/site/Prose";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function RefundRequestPage() {
  return (
    <SiteChrome config={config} path="/refund/">
      <div className="page">
        <header className="page-intro">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="page-lede"><Prose text={content.heroText} /></p> : null}
        </header>
        <div className="doc-grid">
          <nav className="doc-index" aria-label="On this page">
            <ul>
              {content.sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>{s.title}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="doc-body">
            {content.sections.map((s) => (
              <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`}>{s.title}</h2>
                {s.body ? <p><Prose text={s.body} /></p> : null}
                {s.steps?.length ? (
                  <ol className="doc-steps">
                    {s.steps.map((st, i) => (
                      <li key={i}>
                        <strong>{st.title}</strong>
                        <p><Prose text={st.body} /></p>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </section>
            ))}
            <FaqBlock c={content} />
          </div>
        </div>
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
