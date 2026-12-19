"use client";

import { useState } from "react";

/** A copyable takeaway line with its copy control beside it. The text is the
 *  takeaway (a spoken line without its timecode); the button copies exactly
 *  the text shown — never anything else. */
export default function CopyLine({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      area.remove();
      if (!ok) { setFailed(true); return; }
    }
    setFailed(false);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="ss-cluster doc-copyline">
      <span className="doc-copyline-text">{text}</span>
      <button type="button" className="tt-btn tt-btn-quiet" onClick={copy} aria-label={label ?? `Copy: ${text}`}>
        {copied ? "Copied" : "Copy"}
      </button>
      {failed ? <span role="status">Select the line and copy it manually.</span> : null}
    </div>
  );
}
