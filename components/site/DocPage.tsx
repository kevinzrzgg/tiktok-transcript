import type { ReactNode } from "react";
import type { PageContent, PageSection } from "@/lib/content";
import { Prose, SectionBody, SectionTable } from "./Prose.tsx";

type AnyContent = { h1: string; heroText: string; hint?: string; faq?: unknown };

export function FaqBlock({ c }: { c: AnyContent }) {
  const faq = c.faq as { question: string; answer: string }[] | undefined;
  return faq?.length ? <FaqList faq={faq} /> : null;
}

export function PageIntro({ content, lead }: { content: AnyContent; lead?: ReactNode }) {
  return (
    <header className="page-intro">
      <h1>{content.h1}</h1>
      <p className="page-lede">{lead ?? <Prose text={content.heroText} />}</p>
      {content.hint ? <p className="page-hint">{content.hint}</p> : null}
    </header>
  );
}

/** A reading column with the page's sections in their array order. */
export function DocBody({ sections, extra }: { sections: PageSection[]; extra?: Record<string, ReactNode> }) {
  return (
    <div className="doc-grid">
      <nav className="doc-index" aria-label="On this page">
        <ul>
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title}</a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="doc-body">
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
            <h2 id={`${s.id}-h`}>{s.title}</h2>
            <SectionBody section={s} />
            {s.table ? <SectionTable table={s.table} /> : null}
            {extra?.[s.id]}
          </section>
        ))}
      </div>
    </div>
  );
}

export function FaqList({ faq }: { faq: { question: string; answer: string }[] }) {
  return (
    <section className="faq" aria-labelledby="faq-h">
      <h2 id="faq-h">Questions</h2>
      {faq.map((f, i) => (
        <details key={i} className="faq-item">
          <summary>{f.question}</summary>
          <p>
            <Prose text={f.answer} />
          </p>
        </details>
      ))}
    </section>
  );
}

export function BackToTool({ children, line, href = "#tool" }: { children: ReactNode; line?: ReactNode; href?: string }) {
  return (
    <section className="page-close">
      {line ? <p className="page-close-line">{line}</p> : null}
      <a className="btn btn-primary" href={href}>
        {children}
      </a>
    </section>
  );
}
