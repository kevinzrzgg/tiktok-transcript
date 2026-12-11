import { OfferNote } from "@/components/OfferNote";
import { Fragment, type ReactNode } from "react";
import content from "@/content/home.json";
import config from "@/lib/site-config.json";
import type { SiteConfig } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import TranscriptTool from "./TranscriptTool.tsx";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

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

type Section = {
  id: string; title: string; body: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
  table?: { caption: string; columns: string[]; rows: { cells: string[] }[] };
};

function SectionBlock({ section, index }: { section: Section; index: number }) {
  const aside = index % 2 === 1;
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
  const main = sections.filter((section) => section.id !== "closing");
  const closing = sections.find((section) => section.id === "closing");
  const sample = sections.find((section) => section.id === "example");
  const sampleRows = sample?.table?.rows.slice(0, 2) ?? [];
  const updated = (content.updated ?? "").match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
  return (
    <>
      <SiteHeader config={config as SiteConfig} path="/" />
      <main id="main">
        <div className="tt-band">
          <div className="ss-container tt-grid">
            <section className="tt-stage">
              <h1 className="tt-h1">{content.h1}</h1>
              <p className="tt-lede">{renderCopy(content.heroText)}</p>
              {updated ? (
                <p className="tt-updated">Last updated <time dateTime={updated}>{updated}</time></p>
              ) : null}
              <TranscriptTool ui={ui} language="en" />
            </section>
            <aside className="tt-rail" aria-label={ui.sampleTitle}>
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/hero-saved-clip.png" alt={ui.railImageAlt} width="960" height="720" />
                <figcaption>{ui.railCaption}</figcaption>
              </figure>
              <div className="tt-sample">
                <h2>{ui.sampleTitle}</h2>
                <ul>
                  {sampleRows.map((row) => (
                    <li key={row.cells[0]}><span className="tt-time">{row.cells[0]}</span><span><mark>{row.cells[1]}</mark></span></li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        </div>

        {main.map((section, i) => <SectionBlock key={section.id} section={section} index={i} />)}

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
      <SiteFooter config={config as SiteConfig} />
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
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
