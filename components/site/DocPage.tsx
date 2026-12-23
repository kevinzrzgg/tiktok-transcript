import type { ReactNode } from "react";
import type { PageContent, PageSection } from "@/lib/content";
import { Prose, SectionBody, SectionTable } from "./Prose.tsx";

type AnyContent = { h1: string; heroText: string; hint?: string; faq?: unknown };

export function FaqBlock({ c }: { c: AnyContent }) {
  const faq = c.faq as { question: string; answer: string }[] | undefined;
  return faq?.length ? <FaqList faq={faq} /> : null;
}

export function PageIntro({ content, lead, introOnly }: { content: AnyContent; lead?: ReactNode; introOnly?: boolean }) {
  return (
    <header className="page-intro">
      <h1>{content.h1}</h1>
      {!introOnly ? (
        <>
          <p className="page-lede">{lead ?? <Prose text={content.heroText} />}</p>
          {content.hint ? <p className="page-hint">{content.hint}</p> : null}
        </>
      ) : null}
    </header>
  );
}

/** Tool-first pages: the lede and hint move under the tool, so only the h1 sits above it. */
export function PageIntroLede({ content }: { content: AnyContent }) {
  return (
    <div className="page-intro page-intro-under-tool">
      <p className="page-lede"><Prose text={content.heroText} /></p>
      {content.hint ? <p className="page-hint">{content.hint}</p> : null}
    </div>
  );
}

/** The page's own CTA links, in the content file's order. A CTA that points at
 * this very page anchors to the tool instead, so the click scrolls to it. */
export function PageCtas({ ctas, path, selfHref = "#tool" }: { ctas?: { label: string; href: string; primary?: boolean }[]; path?: string; selfHref?: string }) {
  if (!ctas?.length) return null;
  return (
    <p className="page-actions">
      {ctas.map((cta) => (
        <a key={cta.href + cta.label} className={cta.primary ? "btn btn-primary" : "page-actions-link"} href={path != null && cta.href === path ? selfHref : cta.href}>
          {cta.label}
        </a>
      ))}
    </p>
  );
}

/** A reading column with the page's sections in their array order. */
export function DocBody({ sections, extra }: { sections: PageSection[]; extra?: Record<string, ReactNode> }) {
  return (
    <article className="doc-grid">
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
    </article>
  );
}

export function FaqList({
  faq,
  title = "Questions",
  intro,
}: {
  faq: { question: string; answer: string }[];
  title?: string;
  intro?: string;
}) {
  return (
    <section className="faq" aria-labelledby="faq-h">
      <h2 id="faq-h">{title}</h2>
      {intro ? (
        <p className="faq-intro">
          <Prose text={intro} />
        </p>
      ) : null}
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
