import { OfferNote } from "@/components/OfferNote";
import { Fragment, type ReactNode } from "react";
import content from "@/content/home.json";
import { siteConfig as config } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import TranscriptTool from "./TranscriptTool.tsx";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

type Hero = { src: string; alt: string; caption: string; credit: string; sourceUrl: string };

type Section = {
  id: string; title: string; body: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
  table?: { caption: string; columns: string[]; rows: { cells: string[] }[] };
};

/** [text](href) links inside approved copy, rendered as real links. */
function Rich({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  text.split(/(\[[^\]]+\]\([^)]+\))/g).forEach((part, i) => {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (match) parts.push(<a key={i} href={match[2]}>{match[1]}</a>);
    else if (part) parts.push(<Fragment key={i}>{part}</Fragment>);
  });
  return <>{parts}</>;
}

function SectionBlock({ section, index, media }: { section: Section; index: number; media?: Hero }) {
  const aside = Boolean(media) || index % 2 === 1;
  const count = section.items?.length ?? section.steps?.length ?? 0;
  return (
    <section className={`ss-section${aside ? " is-aside" : ""}`} id={section.id} aria-labelledby={`${section.id}-h`}>
      <div className="ss-container ss-section-grid">
        <div className="ss-section-main">
          <h2 id={`${section.id}-h`}>{section.title}</h2>
          {section.body ? <p className="ss-lede"><Rich text={section.body} /></p> : null}
          {section.steps ? (
            <ol className="ss-steps">{section.steps.map((step, i) => (
              <li key={i}><h3>{typeof step === "string" ? `Step ${i + 1}` : step.title}</h3><p><Rich text={typeof step === "string" ? step : step.body} /></p></li>
            ))}</ol>
          ) : null}
          {section.items ? (
            <ul className={`ss-cards ss-cards-${Math.min(count, 3)}`}>{section.items.map((item, i) => (
              <li key={i}><h3>{typeof item === "string" ? "" : item.title}</h3><p><Rich text={typeof item === "string" ? item : item.body} /></p></li>
            ))}</ul>
          ) : null}
        </div>
        {media ? (
          <figure className="ss-figure">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={media.src} alt={media.alt} width={960} height={720} loading="lazy" />
            <figcaption>
              {media.caption}
              {media.sourceUrl ? (
                <a className="ss-credit" href={media.sourceUrl} data-prose-link rel="nofollow noopener" target="_blank">{media.credit}</a>
              ) : (
                <span className="ss-credit">{media.credit}</span>
              )}
            </figcaption>
          </figure>
        ) : null}
        {section.id === "paid" ? <OfferNote /> : null}
        {section.table ? (
          <div className="ss-table-wrap">
            <table className="ss-table">
              <caption>{section.table.caption}</caption>
              <thead><tr>{section.table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{section.table.rows.map((row) => (
                <tr key={row.cells[0]}>{row.cells.map((cell, i) => (i === 0 ? <th scope="row" key={i}>{cell}</th> : <td key={i}>{cell}</td>))}</tr>
              ))}</tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default function HomePage() {
  const sections = content.sections as Section[];
  const closing = sections.find((section) => section.id === "closing") ?? sections[sections.length - 1];
  const body = sections.filter((section) => section.id !== closing?.id);
  const hero = content.hero;
  return (
    <>
      <SiteHeader config={config} path="/" />
      <main id="main">
        <div className="tt-band">
          <div className="ss-container tt-stage">
            <h1 className="tt-h1">{content.h1}</h1>
            <TranscriptTool ui={ui} language="en" />
            <div className="tt-hero-intro"><p>{renderCopy(content.heroText)}</p></div>
          </div>
        </div>

        {body.map((section, i) => (
          <SectionBlock
            key={section.id}
            section={section}
            index={i}
            media={section.id === "how-it-works" ? (hero as Hero) : undefined}
          />
        ))}

        <section className="ss-section ss-faq" id="faq" aria-labelledby="faq-h">
          <div className="ss-container ss-section-grid">
            <div className="ss-section-main">
              <h2 id="faq-h">{ui.faqTitle}</h2>
              {content.faq.map((entry) => (
                <details key={entry.question}><summary>{entry.question}</summary><p><Rich text={entry.answer} /></p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="ss-section ss-closing" id={closing?.id} aria-labelledby="closing-h">
          <div className="ss-container">
            <h2 id="closing-h">{closing?.title}</h2>
            <p>{closing?.body}</p>
            <a className="ss-btn ss-btn-primary" href="#tool">{ui.closingAction}</a>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link>{label}</a>;
  });
}
