"use client";

import { useState, type FormEvent } from "react";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

type Status = { kind: "idle" | "sending" | "ok" | "error"; text: string };

export function ContactForm() {
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "" });
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status.kind === "sending") return;
    if (!email.trim() || !message.trim()) {
      setStatus({ kind: "error", text: ui.contactEmpty });
      return;
    }
    setStatus({ kind: "sending", text: ui.contactSending });
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message, page: "contact", path: "/contact/" }),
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
    <form className="contact-form" data-shipsite-contact onSubmit={submit}>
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
  );
}
