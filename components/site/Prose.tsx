import CopyLine from "./CopyLine.tsx";
import { Fragment, type ReactNode } from "react";
import config from "@/lib/site-config.json";
import type { PageSection } from "@/lib/content";

// Inline approved copy: **bold**, [label](href) and line breaks.
export function Prose({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={key++}>{m[1]}</strong>);
    else {
      const href = m[3];
      const own = href.startsWith("/") || href.includes(config.domain);
      out.push(
        <a key={key++} href={href} {...(own ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
          {m[2]}
        </a>
      );
    }
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out.map((n, i) => (typeof n === "string" && i ? <Fragment key={i}>{n}</Fragment> : n))}</>;
}

export function SectionBody({ section }: { section: PageSection }) {
  return (
    <>
      {section.body ? <Prose text={section.body} /> : null}
      {section.lines?.length ? (
        <ol className="tt-lines doc-lines">
          {section.lines.map(({ time, text }) => (
            <li className="tt-line" key={time}>
              <span>{time}</span>
              <span className="tt-text">{text}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {section.copyText ? <CopyLine text={section.copyText} /> : null}
      {section.items?.length ? (
        section.items.every((it) => "title" in it && it.title) ? (
          <dl className="doc-list">
            {section.items.map((it: { title?: string; body?: string; text?: string }, i: number) => (
              <div key={i}>
                {it.title ? <dt>{it.title}</dt> : null}
                <dd>
                  <Prose text={it.body ?? it.text ?? ""} />
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <ul className="doc-bullets">
            {section.items.map((it: { body?: string; text?: string }, i: number) => (
              <li key={i}>
                <Prose text={it.body ?? it.text ?? ""} />
              </li>
            ))}
          </ul>
        )
      ) : null}
      {section.steps?.length ? (
        <ol className="doc-steps">
          {section.steps.map((st: { text?: string; body?: string; title?: string }, i: number) => (
            <li key={i}>
              <Prose text={st.text ?? st.body ?? st.title ?? ""} />
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

export function SectionTable({ table }: { table: NonNullable<PageSection["table"]> }) {
  const cols = table.columns ?? [];
  // Rows that open with their own label cell get a matching empty header cell,
  // so the first data column lines up under the first heading.
  const leadLabel =
    table.rows.length > 0 &&
    (Array.isArray(table.rows[0])
      ? table.rows[0].length
      : ((table.rows[0] as { cells?: unknown[] }).cells ?? Object.values(table.rows[0] as Record<string, unknown>)).length) ===
      cols.length + 1;
  return (
    <div className="doc-table-wrap">
      <table className="doc-table">
        {cols.length ? (
          <thead>
            <tr>
              {leadLabel ? <th key="row-label" scope="col" aria-label="Difference" /> : null}
              {cols.map((c, i) => (
                <th key={i} scope="col">{typeof c === "string" ? c : String((c as {label?:string;key?:string}).label ?? (c as {key?:string}).key ?? "")}</th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {(Array.isArray(r) ? r : (r.cells ?? Object.values(r))).map((c, j) => (j === 0 ? <th scope="row" key={j}>{String(c)}</th> : <td key={j} data-label={String(cols[j] ?? "")}>{String(c)}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
