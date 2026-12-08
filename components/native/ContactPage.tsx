"use client";

import { useState, type FormEvent } from "react";
import content from "@/content/contact.json";
import config from "@/lib/site-config.json";
import { uiStringsFor } from "@/lib/ui-strings";
import { Prose } from "@/components/site/Prose";
import { BackToTool } from "@/components/site/DocPage";

const ui = uiStringsFor("en");

type Status = { kind: "idle" | "sending" | "ok" | "error"; text: string };

export default function ContactPage() {
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "" });
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.kind === "sending") return;
    setStatus({ kind: "sending", text: ui.contactSending });
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message, page: "contact" }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus({ kind: "ok", text: ui.contactSent });
      setEmail("");
      setMessage("");
    } catch {
      setStatus({ kind: "error", text: ui.contactFailed });
    }
  }

  return (
    <div className="page contact-page">
      <div className="page-intro">
        <h1>{content.h1}</h1>
        <p className="page-lede"><Prose text={content.heroText} /></p>
      </div>
      <div className="contact-grid">
        <form className="contact-form" data-shipsite-contact onSubmit={submit} noValidate>
          <label htmlFor="contact-email">{ui.contactEmail}</label>
          <input
            id="contact-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <label htmlFor="contact-message">{ui.contactMessage}</label>
          <textarea
            id="contact-message"
            name="message"
            required
            rows={8}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <button className="btn btn-primary" type="submit" disabled={status.kind === "sending"} aria-busy={status.kind === "sending"}>
            {status.kind === "sending" ? ui.contactSending : ui.contactSend}
          </button>
          <p className="contact-status" data-shipsite-status role="status" aria-live="polite" data-state={status.kind}>
            {status.text}
          </p>
        </form>
        <div className="contact-side">
          {content.sections.map((s) => (
            <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{s.title}</h2>
              <p>
                <Prose text={s.body} />
              </p>
            </section>
          ))}

        </div>
      </div>
      <BackToTool>{ui.closingAction}</BackToTool>
    </div>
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
