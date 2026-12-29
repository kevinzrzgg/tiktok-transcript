import { Fragment, type ReactNode } from "react";
import content from "@/content/home.json";
import { siteConfig as config } from "@/lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import TranscriptTool from "./TranscriptTool";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageImage, PageSection } from "@/lib/content";

const ui = uiStringsFor("en");

// Guides a visitor who landed here often needs next: labels come from the
// routes' own nav copy (same pattern as the guide pages' related-pages nav).
const related = ["/tiktok-video-to-text/", "/toktranscript/", "/tiktok-script-extractor/", "/how-to-get-tiktok-transcript/"]
  .map((href) => ({ href, route: config.routes.find((r) => r.path === href) }))
  .filter((r) => r.route);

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

/** A content picture with its derived variants and its credit. */
function Figure({ image }: { image: PageImage }) {
  const stem = (image.src.split("/").pop() ?? "").replace(/\.[a-z0-9]+$/i, "");
  return (
    <figure className="ss-figure">
      <picture>
        <source
          type="image/avif"
          srcSet={`/images/derived/${stem}.w480.avif 480w, /images/derived/${stem}.w960.avif 960w`}
          sizes="(max-width: 760px) 92vw, 420px"
        />
        <source
          type="image/webp"
          srcSet={`/images/derived/${stem}.w480.webp 480w, /images/derived/${stem}.w960.webp 960w`}
          sizes="(max-width: 760px) 92vw, 420px"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.src} alt={image.alt} width={960} height={1276} loading="lazy" decoding="async" />
      </picture>
      {image.caption ? (
        <figcaption>
          {image.caption}
          {image.sourceUrl ? (
            <a className="ss-credit" href={image.sourceUrl} rel="nofollow noopener" target="_blank">{image.credit}</a>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

function TableBlock({ table }: { table: NonNullable<PageSection["table"]> }) {
  return (
    <div className="ss-table-wrap">
      <table className="ss-table">
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>{table.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.cells[0]}>
              {row.cells.map((cell, i) => (i === 0 ? <th scope="row" key={i}>{cell}</th> : <td key={i}>{cell}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <p className="ss-table-date">Sample checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time></p>
      ) : null}
    </div>
  );
}

function SectionBlock({ section, index }: { section: PageSection; index: number }) {
  // Banded background follows position. The rail beside the prose is real only
  // when the section has its own figure — a section with nothing beside its
  // prose spans the full line instead of leaving an empty column.
  const banded = index % 2 === 1;
  const media = section.image;
  const hasRail = Boolean(media);
  const count = section.items?.length ?? 0;
  const columns = hasRail ? 1 : Math.min(Math.max(count, 1), 3);
  return (
    <section className={`ss-section${banded ? " is-aside" : ""}`} id={section.id} aria-labelledby={`${section.id}-h`}>
      <div className={`ss-container ss-section-grid${hasRail ? "" : " ss-section-wide"}`}>
        <div className="ss-section-main">
          <h2 id={`${section.id}-h`}>{section.title}</h2>
          {section.body ? <p className="ss-lede"><Rich text={section.body} /></p> : null}
          {section.steps?.length ? (
            <ol className="ss-steps">
              {section.steps.map((step, i) => (
                <li key={i}><h3>{step.title}</h3><p><Rich text={step.body} /></p></li>
              ))}
            </ol>
          ) : null}
          {section.items?.length ? (
            <ul className={`ss-cards ss-cards-${columns}`} data-columns={String(columns)} data-odd={count % 2 === 1 ? "" : undefined}>
              {section.items.map((item, i) => (
                <li key={i}><h3>{item.title}</h3><p><Rich text={item.body} /></p></li>
              ))}
            </ul>
          ) : null}
          {section.table ? <TableBlock table={section.table} /> : null}
        </div>
        {media ? <Figure image={media} /> : null}
      </div>
    </section>
  );
}

export default function HomePage() {
  const sections = content.sections;
  const faqSection = sections.find((s) => s.id === "faq");
  const body = sections.filter((s) => s.id !== faqSection?.id);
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
          <p><Rich text={content.heroText} /></p>
        </div>

        {body.map((section, i) => (
          <SectionBlock key={section.id} section={section} index={i} />
        ))}

        {faqSection ? (
          <section className="ss-section ss-faq" id="faq" aria-labelledby="faq-h">
            <div className="ss-container ss-section-grid ss-section-wide">
              <div className="ss-section-main">
                <h2 id="faq-h">{faqSection.title}</h2>
                {faqSection.body ? <p className="ss-lede"><Rich text={faqSection.body} /></p> : null}
                {(content.faq ?? []).map((entry) => (
                  <details key={entry.question}>
                    <summary>{entry.question}</summary>
                    <p><Rich text={entry.answer} /></p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* homepage sections carry their own container; the guide pages' .page
            pad does not exist here, so the nav takes one itself. */}
        <div className="ss-container">
          <nav className="related-pages" aria-label="Related pages">
            <ul className="tt-export">
              {related.map(({ href, route: r }) => (
                <li key={href}>
                  <a href={href}>{r?.navLabel ?? href}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <section className="ss-section ss-closing">
          <div className="ss-container ss-closing-inner">
            <a className="ss-btn ss-btn-primary" href="#tool">{ui.closingAction}</a>
          </div>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
