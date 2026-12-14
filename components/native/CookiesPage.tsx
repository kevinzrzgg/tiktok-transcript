import content from "@/content/cookies.json";
import { BackToTool } from "@/components/site/DocPage";
import { Prose } from "@/components/site/Prose";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function CookiesPage() {
  return (
    <SiteChrome config={config} path="/cookies/">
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
                {s.items?.length ? (
                  <dl className="doc-list">
                    {s.items.map((it, i) => (
                      <div key={i}>
                        <dt>{it.title}</dt>
                        <dd><Prose text={it.body} /></dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </section>
            ))}
          </div>
        </div>
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
