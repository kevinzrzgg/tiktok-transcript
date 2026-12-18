import { OfferNote } from "@/components/OfferNote";
import { Fragment, type ReactNode } from "react";
import content from "@/content/home.json";
import { siteConfig as config } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import TranscriptTool from "./TranscriptTool";
import RecoveryOffer from "./RecoveryOffer";
import CloudMinutesFromContract from "./CloudMinutesFromContract";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

type Hero = { src: string; alt: string; caption: string; credit: string; sourceUrl: string };

type Section = {
  id: string; title: string; body: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
  table?: { caption: string; columns: string[]; rows: { cells: string[] }[] };
  aside?: { table: { caption: string; columns: string[]; rows: { cells: string[] }[] } };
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

/** The tool's own result, drawn in code: the transcript a finished run returns. */
function TranscriptSample() {
  const lines: [string, string][] = [
    ["00:04", "Okay, so here is the trick nobody tells you about."],
    ["00:09", "Save the clip first, then drop the file in — that is it."],
    ["00:16", "Every phrase comes back stamped with the second it starts."],
  ];
  const srtLines: [string, string][] = [
    ["1", "00:00:04,000 --> 00:00:08,900 — Okay, so here is the trick nobody tells you about."],
    ["2", "00:00:16,000 --> 00:00:20,400 — Every phrase comes back stamped with the second it starts."],
  ];
  return (
    <figure className="ss-sample">
      <div className="ss-sample-bar">
        <span>clip-saved-from-tiktok.mp4</span>
        <span>00:42</span>
      </div>
      <div className="ss-sample-lines">
        {lines.map(([ts, text]) => (
          <p key={ts}><span className="ss-sample-ts">{ts}</span>{text}</p>
        ))}
      </div>
      <div className="ss-sample-bar">
        <span>clip-saved-from-tiktok.srt</span>
        <span>2 of the cues in the file</span>
      </div>
      <div className="ss-sample-lines">
        {srtLines.map(([no, text]) => (
          <p key={no}><span className="ss-sample-ts">{no}</span>{text}</p>
        ))}
      </div>
      <div role="group" className="ss-sample-actions" aria-label="Take the transcript away as">
        <span className="ss-sample-chip">Copy</span>
        <span className="ss-sample-chip">TXT</span>
        <span className="ss-sample-chip">SRT</span>
        <span className="ss-sample-chip">VTT</span>
      </div>
      <figcaption>What a finished run returns: every line timed, ready to search, copy or download as TXT, SRT or VTT — and below, how the same lines look inside the SRT download.</figcaption>
    </figure>
  );
}

// The section tables share one rendering so a section can carry its table in
// the rail beside the prose (aside) or across the full line (wide). An aside
// table is short beside a full prose column, so it spans both grid columns
// below the prose instead of leaving an empty rail.
function SectionTable({ table, span }: { table: NonNullable<Section["table"]>; span?: boolean }) {
  return (
    <div className={`ss-table-wrap${span ? " ss-table-span" : ""}`}>
      <table className="ss-table">
        <caption>{table.caption}</caption>
        <thead><tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{table.rows.map((row) => (
          <tr key={row.cells[0]}>{row.cells.map((cell, i) => (i === 0 ? <th scope="row" key={i}>{cell}</th> : <td key={i}>{cell}</td>))}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function SectionBlock({ section, index, media }: { section: Section; index: number; media?: Hero }) {
  // Banded background follows position. The rail beside the prose is real only
  // when the section has its own figure or table — a section with nothing
  // beside its prose spans the full line instead of leaving an empty column.
  const banded = index % 2 === 1;
  const hasRail = Boolean(media) || Boolean(section.aside);
  const count = section.items?.length ?? section.steps?.length ?? 0;
  const columns = hasRail ? 1 : Math.min(Math.max(count, 1), 3);
  return (
    <section className={`ss-section${banded ? " is-aside" : ""}`} id={section.id} aria-labelledby={`${section.id}-h`}>
      <div className={`ss-container ss-section-grid${hasRail ? "" : " ss-section-wide"}`}>
        <div className="ss-section-main">
          <h2 id={`${section.id}-h`}>{section.title}</h2>
          {section.body ? <p className="ss-lede"><Rich text={section.body} /></p> : null}
          {section.id === "cloud-minutes" ? <CloudMinutesFromContract /> : null}
          {section.steps ? (
            <ol className="ss-steps">{section.steps.map((step, i) => (
              <li key={i}><h3>{typeof step === "string" ? `Step ${i + 1}` : step.title}</h3><p><Rich text={typeof step === "string" ? step : step.body} /></p></li>
            ))}</ol>
          ) : null}
          {section.items ? (
            <ul className={`ss-cards ss-cards-${columns}`} data-columns={String(columns)} data-odd={count % 2 === 1 ? "" : undefined}>{section.items.map((item, i) => (
              <li key={i}><h3>{typeof item === "string" ? "" : item.title}</h3><p><Rich text={typeof item === "string" ? item : item.body} /></p></li>
            ))}</ul>
          ) : null}
          {section.id === "real-example" ? <TranscriptSample /> : null}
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
        {section.aside?.table ? <SectionTable table={section.aside.table} span /> : null}
        {!section.aside && section.table ? <SectionTable table={section.table} /> : null}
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
          </div>
        </div>

        <div className="tt-hero-intro">
          <p>{renderCopy(content.heroText)}</p>
          <p className="tt-updated">Last updated {content.updated}.</p>
        </div>

        <RecoveryOffer />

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
