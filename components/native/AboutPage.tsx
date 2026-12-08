import content from "@/content/about.json";
import { PageIntro, BackToTool } from "@/components/site/DocPage";
import { Prose } from "@/components/site/Prose";
import { uiStringsFor } from "@/lib/ui-strings";

export default function AboutPage() {
  return (
    <div className="page">
      <PageIntro content={content} />
      <div className="about-grid">
        {content.sections.map((s) => (
          <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
            <h2 id={`${s.id}-h`}>{s.title}</h2>
            {s.body ? <p><Prose text={s.body} /></p> : null}
            {s.items?.length ? <ul className="doc-bullets">{s.items.map((it, i) => <li key={i}><Prose text={String(it)} /></li>)}</ul> : null}
          </section>
        ))}
      </div>
      <BackToTool>{uiStringsFor("en").closingAction}</BackToTool>
    </div>
  );
}
