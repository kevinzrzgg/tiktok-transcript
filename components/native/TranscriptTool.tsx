"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from "react";
import { createMediaTranscriber, type MediaSegment } from "@/lib/media-transcription";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";
import { LimitCard, OfferCard, PaywallMoments, WaitCompare, type PaywallOffer } from "@/components/Paywall";

export type TranscriptToolStrings = UiStrings;

const VALID = /\.(wav|webm|mp4|m4v|mov|m4a|aac|flac|ogg)$/i;
const MAX_BYTES = 500 * 1024 * 1024;

type Stage = "decoding" | "loading" | "transcribing";
type Status = "idle" | "working" | "success" | "error";

export type TranscriptLine = { start: number; end: number; text: string };

/** mm:ss, the way the result shows a time. */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** 00:00:00,000 for caption files. */
export function stamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  const pad = (n: number, w: number) => String(n).padStart(w, "0");
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)},${pad(ms % 1000, 3)}`;
}

export function toTxt(lines: TranscriptLine[]): string {
  return lines.map((line) => `${clock(line.start)}  ${line.text}`).join("\n") + "\n";
}
export function toSrt(lines: TranscriptLine[]): string {
  return lines.map((line, i) => `${i + 1}\n${stamp(line.start)} --> ${stamp(line.end)}\n${line.text}\n`).join("\n");
}
export function toVtt(lines: TranscriptLine[]): string {
  return "WEBVTT\n\n" + lines.map((line) => `${stamp(line.start)} --> ${stamp(line.end)}\n${line.text}\n`).join("\n");
}

/** Caption timings need a real end: a segment without one runs to the next line. */
export function timedSegments(segments: MediaSegment[]): TranscriptLine[] {
  return segments.map((segment, i) => {
    const next = segments[i + 1]?.start;
    const end = segment.end > segment.start ? segment.end : next && next > segment.start ? next : segment.start + 3;
    return { start: segment.start, end, text: segment.text };
  });
}

/** 00:07 — the HTML <time> datetime form of a clock (01:02:03 past an hour). */
export function isoStamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  return h ? `${pad(h)}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}` : `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** The site's own sample voiceover and the transcript a real on-device run returned
 * for it. "Try an example" shows this stored result — the same render a visitor's
 * file gets (player, timestamps, search) — without loading the model, which stays
 * for real runs. */
const EXAMPLE_CLIP = "/audio/example-clip.mp3";
const EXAMPLE_LINES: TranscriptLine[] = [
  { start: 0.24, end: 3.98, text: "Save the stems when you chop the herbs." },
  { start: 4.21, end: 6.74, text: "They go into the pan at the end." },
  { start: 7.02, end: 11.48, text: "That way nothing burns, and the transcript keeps every word in order." },
];

/** The line's text with every hit of the search wrapped in <mark>. */
function highlight(text: string, query: string): ReactNode {
  if (!query) return text;
  const needle = query.toLowerCase();
  if (!needle) return text;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let at = 0;
  for (;;) {
    const hit = lower.indexOf(needle, at);
    if (hit === -1) { parts.push(text.slice(at)); break; }
    parts.push(text.slice(at, hit), <mark key={hit}>{text.slice(hit, hit + needle.length)}</mark>);
    at = hit + needle.length;
  }
  return parts;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export default function TranscriptTool({ ui, language = "en" }: { ui: TranscriptToolStrings; language?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [stage, setStage] = useState<Stage>("decoding");
  const [elapsed, setElapsed] = useState(0);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const paywallSeen = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [cancelNote, setCancelNote] = useState(false);
  const [timingsEstimated, setTimingsEstimated] = useState(false);
  // Same figures as GET /api/pay/plan offers[] entry id "creator-intro" (backend TIERS / INTRO). Seeded so the
  // wait card is on screen the moment transcription starts, even before that route answers.
  const [waitOffer, setWaitOffer] = useState<(PaywallOffer & {
    freeSeconds?: number;
    paidSeconds?: number;
    freeMinutes?: number;
    paidMinutes?: number;
    afterSeconds?: number;
  }) | null>({
    id: "creator-intro",
    tierId: "creator",
    button: "Get Creator",
    terms: "$2.49 for your first month, then $9/month — for new customers only",
    href: "/api/pay/checkout?plan=creator",
    freeSeconds: 180,
    paidSeconds: 60,
    freeMinutes: 120,
    paidMinutes: 180,
    afterSeconds: 20,
  });
  const [tooLong, setTooLong] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const transcriber = useRef<ReturnType<typeof createMediaTranscriber> | null>(null);
  if (!transcriber.current) transcriber.current = createMediaTranscriber();
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationRef = useRef(0);
  const stageRef = useRef<Stage>("decoding");
  const startedAt = useRef(0);

  useEffect(() => () => { abortRef.current?.abort(); transcriber.current?.dispose(); if (timerRef.current) clearInterval(timerRef.current); }, []);

  // Catalog figures only: free stop, Creator length, and when the wait card appears. Never invented times.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/pay/plan")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (cancelled || !Array.isArray(body?.offers)) return;
        const offer = body.offers.find((o) => o?.id === "creator-intro") as {
          id?: string;
          tier_id?: string;
          intro_price_usd?: number;
          price_usd?: number;
          period?: string;
          button?: string;
          checkout_path?: string;
          free_seconds?: number;
          paid_seconds?: number;
          free_max_video_minutes?: number;
          paid_max_video_minutes?: number;
          wait_offer_after_seconds?: number;
        };
        const intro = offer.intro_price_usd;
        const renewal = offer.price_usd;
        if (typeof intro !== "number" || typeof renewal !== "number") return;
        if (typeof offer.free_seconds !== "number" || typeof offer.paid_seconds !== "number") return;
        if (typeof offer.free_max_video_minutes !== "number" || typeof offer.paid_max_video_minutes !== "number") return;
        if (typeof offer.wait_offer_after_seconds !== "number") return;
        const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
        const period = offer.period === "year" ? "year" : "month";
        setWaitOffer({
          id: offer.id || "creator-intro",
          tierId: offer.tier_id || "creator",
          button: offer.button || "Get Creator",
          terms: `${money(intro)} for your first ${period}, then ${money(renewal)}/${period} — for new customers only`,
          href: offer.checkout_path || "/api/pay/checkout?plan=creator",
          freeSeconds: offer.free_seconds,
          paidSeconds: offer.paid_seconds,
          freeMinutes: offer.free_max_video_minutes,
          paidMinutes: offer.paid_max_video_minutes,
          afterSeconds: offer.wait_offer_after_seconds,
        });
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  // The example: the stored transcript of the site's own sample voiceover, rendered by
  // the same result view a visitor's file gets. No model load — that stays for real runs.
  const exampleRef = useRef(false);
  const loadExample = useCallback(() => {
    abortRef.current?.abort();
    if (timerRef.current) clearInterval(timerRef.current);
    audioRef.current?.pause();
    setPlaying(false);
    setError(null);
    setTooLong(false);
    setCancelNote(false);
    setTimingsEstimated(false);
    setQuery("");
    setCopied(false);
    exampleRef.current = true;
    setFile(null);
    const last = EXAMPLE_LINES[EXAMPLE_LINES.length - 1];
    const end = last ? last.end : 0;
    durationRef.current = end;
    setDuration(end);
    setPosition(0);
    setProgress(0);
    setLines(EXAMPLE_LINES);
    setStatus("success");
  }, []);

  // The offer is mounted only after a result, so the kit's scan of a card that was never in the first DOM
  // does not fire. Record paywall_shown once, with the reason the card names, when that offer is shown.
  useEffect(() => {
    if (status !== "success" || paywallSeen.current) return;
    paywallSeen.current = true;
    track("paywall_shown", { moment: "result", reason: "faster", offer: "creator-intro" });
  }, [status]);

  useEffect(() => {
    if (!file) { if (!exampleRef.current) setSourceUrl(null); return; }
    const url = URL.createObjectURL(file);
    setSourceUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const accept = useCallback((picked: File | undefined | null) => {
    if (!picked) return;
    abortRef.current?.abort();
    if (timerRef.current) clearInterval(timerRef.current);
    exampleRef.current = false;
    transcriber.current?.dispose(); transcriber.current = createMediaTranscriber();
    setStatus("idle"); setLines([]); setCancelNote(false); setElapsed(0); setProgress(0); setCopied(false); setTooLong(false); setQuery("");
    audioRef.current?.pause();
    if (picked.size > MAX_BYTES || !picked.size) { setFile(null); setError(ui.errorEmpty); return; }
    // A file the tool cannot read is a refused run, not an empty form: the state says so and stays pressable.
    if (!VALID.test(picked.name)) { setFile(null); setError(ui.errorBadFile); setStatus("error"); return; }
    setError(null); setFile(picked);
    const probe = document.createElement("video");
    const url = URL.createObjectURL(picked);
    const finish = (seconds: number) => {
      durationRef.current = seconds;
      URL.revokeObjectURL(url);
      probe.removeAttribute("src");
      probe.load();
      const cap = waitOffer?.freeMinutes;
      if (typeof cap === "number" && seconds > cap * 60 + 0.5) {
        setTooLong(true);
        setError(`This file is ${Math.ceil(seconds / 60)} minutes. A free run stops at ${cap} minutes.`);
        setStatus("error");
      }
    };
    probe.preload = "metadata";
    probe.onloadedmetadata = () => { if (Number.isFinite(probe.duration)) finish(probe.duration); else URL.revokeObjectURL(url); };
    probe.onerror = () => URL.revokeObjectURL(url);
    probe.src = url;
  }, [ui.toolFormats, waitOffer]);

  const onPick = (event: ChangeEvent<HTMLInputElement>) => { accept(event.target.files?.[0]); event.target.value = ""; };
  const onDrop = (event: DragEvent<HTMLElement>) => { event.preventDefault(); setDragging(false); accept(event.dataTransfer.files?.[0]); };

  async function run() {
    if (tooLong) return;
    if (!file) { if (!error) { setError(ui.toolStartWaiting); inputRef.current?.focus(); } return; }
    // "Used the tool": the visitor pressed Transcribe with a real file. The kit only watches ToolFrame, and this tool is not one.
    track("task_start", { tool: "tiktok-transcript" });
    const engine = transcriber.current!;
    const controller = new AbortController();
    abortRef.current = controller;
    audioRef.current?.pause();
    setError(null); setLines([]); setStatus("working"); setStage("decoding"); setProgress(4); setElapsed(0); setEtaSeconds(null);
    startedAt.current = performance.now();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      const seconds = (performance.now() - startedAt.current) / 1000;
      setElapsed(seconds);
      if (stageRef.current === "transcribing") {
        const expected = durationRef.current * 0.5 + 6;
        setProgress(Math.min(94, 22 + (seconds / expected) * 70));
        // Rough time left on the free run, only once the clip's length is known; hidden on decoding/loading.
        setEtaSeconds(durationRef.current > 0 ? Math.max(0, Math.round(expected - seconds)) : null);
      } else {
        setEtaSeconds(null);
      }
    }, 250);
    try {
      const result = await engine.transcribe(file, {
        signal: controller.signal,
        onProgress: (next) => { stageRef.current = next; setStage(next); setProgress(next === "decoding" ? 4 : next === "loading" ? 12 : 22); },
      });
      durationRef.current = result.durationSeconds; setDuration(result.durationSeconds);
      const timed = timedSegments(result.segments);
      setLines(timed);
      setProgress(100);
      setStatus("success");
      track("task_complete", { tool: "tiktok-transcript" });
    } catch (reason) {
      if (controller.signal.aborted) { setCancelNote(true); setStatus("idle"); }
      else if (reason instanceof Error && reason.message === "No speech detected") {
        const seconds = (reason as unknown as { durationSeconds?: number }).durationSeconds ?? 0;
        durationRef.current = seconds; setDuration(seconds);
        setLines([{ start: 0, end: seconds, text: ui.noSpeech }]);
        setProgress(100); setStatus("success");
        track("task_complete", { tool: "tiktok-transcript" });
      } else if (reason instanceof Error && "partialText" in reason && (reason as { partialText: string | null }).partialText) {
        // The words were heard but their exact times failed: show them with even, estimated times.
        const parts = (reason as { partialText: string }).partialText.split(/(?<=[.!?])\s+/).filter((t) => t.trim());
        const total = durationRef.current || 0, each = total ? Math.max(0.5, total / parts.length) : 3;
        setLines(parts.map((text, i) => ({ start: i * each, end: (i + 1) * each, text: text.trim() })));
        setTimingsEstimated(true);
        setProgress(100); setStatus("success");
        track("task_complete", { tool: "tiktok-transcript" });
      } else {
        setError(reason instanceof Error ? reason.message : ui.errorGeneric);
        setStatus("error");
        track("task_error", { tool: "tiktok-transcript" });
      }
    } finally {
      if (timerRef.current) clearInterval(timerRef.current);
      setEtaSeconds(null);
      abortRef.current = null;
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void run(); };
  const cancel = () => { abortRef.current?.abort(); setStatus("idle"); setCancelNote(true); if (timerRef.current) clearInterval(timerRef.current); };
  const reset = () => { abortRef.current?.abort(); exampleRef.current = false; setFile(null); setLines([]); setStatus("idle"); setError(null); setCancelNote(false); audioRef.current?.pause(); };

  const copy = async () => {
    const text = lines.map((line) => line.text).join("\n");
    try { await navigator.clipboard.writeText(text); }
    catch { const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0"; document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove(); }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const seekTo = (seconds: number) => {
    const audio = audioRef.current; if (!audio) return;
    audio.currentTime = seconds;
    void audio.play().catch(() => undefined);
  };

  const base = file ? file.name.replace(/\.[^.]+$/, "") : "transcript";
  const stageLine = stage === "decoding" ? ui.stageDecoding : stage === "loading" ? ui.stageLoading : ui.stageTranscribing;
  const lastTime = lines.length ? lines[lines.length - 1].end : 0;
  const hasSpeech = lines.length > 0 && lines[0].text !== ui.noSpeech;
  const ready = !!file && status !== "working";
  const searchQuery = query.trim().toLowerCase();
  const shownLines = searchQuery ? lines.filter((line) => line.text.toLowerCase().includes(searchQuery)) : lines;

  return (
    <section id="tool" className="tt" data-capability="tiktok-transcript" data-operation="tool-spec" data-tool-id="tiktok-transcript" data-state={status === "success" ? "success" : status === "working" ? "working" : file ? "ready" : "empty"} aria-labelledby="tt-heading">
      <h2 id="tt-heading" className="tt-heading">{ui.toolStart}</h2>
      <div className="ss-tool-body">
      <div className="ss-tool-part tt-part-input">
      <form className="tt-form" onSubmit={onSubmit} noValidate>
        <label htmlFor="tt-file" className={`tt-drop${dragging ? " is-dragging" : ""}${file ? " has-file" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
          <input ref={inputRef} data-tool-input="source" id="tt-file" className="tt-file" type="file" accept=".mp4,.mov,.webm,.m4a,.wav,audio/*,video/mp4" onChange={onPick} aria-describedby="tt-hint" />
          <span className="ss-dz-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v10" /><path d="m8 9 4 4 4-4" /><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /></svg></span>
          <span className="tt-drop-title">{file ? formatMessage(ui.toolFileNamed, { name: file.name, size: `${(file.size / (1024 * 1024)).toFixed(file.size > 10 * 1024 * 1024 ? 0 : 1)} MB` }) : ui.toolDropTitle}</span>
          <span className="ss-drop-small" id="tt-hint">{ui.toolDropHint}. {ui.toolFormats}</span>
          <span className="ss-secondary">{file ? ui.toolChangeFile : ui.toolChooseFile}</span>
        </label>
        {error && status !== "working" && <p className="tt-error" role="alert">{error}</p>}
        {cancelNote && status === "idle" && <p className="tt-note" role="status">{ui.errorCancelled}</p>}
        {status === "working" ? (
          <button type="button" className="ss-primary tt-stop" onClick={cancel}>{ui.toolCancel}</button>
        ) : (
          <>
            <button type="submit" className="ss-primary" data-jtbd-action="transcribe" data-tool-primary aria-disabled={(!ready && !error) || tooLong} onClick={() => { if (tooLong) return; if (!ready && !error) { setError(ui.toolStartWaiting); setStatus("error"); } }}>{status === "success" ? ui.toolAgain : file && !tooLong ? ui.toolStart : error === ui.errorBadFile ? ui.toolErrorFile : ui.toolStartWaiting}</button>
            <button type="button" className="tt-example" onClick={loadExample}>{ui.toolExample}</button>
            {tooLong && waitOffer && waitOffer.freeMinutes != null && waitOffer.paidMinutes != null ? (
              <LimitCard
                offer={waitOffer}
                title={`This file is longer than the free ${waitOffer.freeMinutes}-minute run`}
                freeLabel="Free, on this device"
                paidLabel="Creator, on our servers"
                limit={{ free: waitOffer.freeMinutes, paid: waitOffer.paidMinutes, unit: "minute" }}
                workaround="Trim it under the free length and transcribe it here."
                lang={language}
              />
            ) : null}
          </>
        )}
        <p className="tool-hint">{ui.toolHintFree}</p>
      </form>
      </div>
      <div className="ss-tool-part ss-tool-result">
        {!file && status !== "working" && status !== "success" ? null : (
          <div className="result-head">
            <h2 className="result-title">{ui.resultTitle}</h2>
            {status === "success" ? <input className="result-search" type="search" placeholder={ui.resultSearch} aria-label={ui.resultSearch} value={query} onChange={(e) => setQuery(e.target.value)} /> : null}
          </div>
        )}
        {status === "working" ? (
          <div className="tt-working">
            <div className="tt-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-valuetext={`${stageLine}, ${formatMessage(ui.elapsed, { time: clock(elapsed) })}`}>
              <span className="tt-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <p className="tt-stage" role="status" aria-live="polite">{stageLine}. <span className="tt-elapsed">{formatMessage(ui.elapsed, { time: clock(elapsed) })}</span>{stage === "transcribing" && etaSeconds !== null ? <span className="tt-elapsed"> · About {clock(etaSeconds)} left (estimate) — {ui.etaComeBack}</span> : null}{stage !== "transcribing" && durationRef.current > 0 ? <span className="tt-elapsed"> · {formatMessage(ui.etaTotal, { time: clock(durationRef.current * 0.5 + 6 + 8) })}</span> : null}</p>
            <p className="tt-note">{ui.waitFreeNote}</p>
            <button type="button" className="tt-btn tt-btn-quiet" onClick={cancel}>{ui.toolCancel}</button>
            {waitOffer && waitOffer.freeSeconds != null && waitOffer.paidSeconds != null && elapsed >= (waitOffer.afterSeconds ?? 20) ? (
              <PaywallMoments>
                <div className="tt-wait-paywall">
                  <WaitCompare
                    offer={waitOffer}
                    title={ui.waitCardTitle}
                    freeSeconds={waitOffer.freeSeconds}
                    paidSeconds={waitOffer.paidSeconds}
                    freeLabel={ui.waitCardFree}
                    paidLabel={ui.waitCardPaid}
                    lang={language}
                    dismissLabel={ui.waitCardDismiss}
                  />
                </div>
              </PaywallMoments>
            ) : null}
          </div>
        ) : file ? null : (
          <p className="empty-note">{ui.resultEmpty}</p>
        )}
      </div>
      </div>

      {status === "success" && (
        <div className="tt-result" data-tool-result>
          {timingsEstimated && <p className="tt-note" role="status">{ui.timingsEstimated}</p>}
          {!hasSpeech && <p className="tt-note" role="status">{formatMessage(ui.noSpeechNote, { time: clock(duration) })}</p>}
          {searchQuery && !shownLines.length && <p className="tt-note" role="status">{ui.resultNoMatch}</p>}
          {sourceUrl && hasSpeech && (
            <div className="tt-player">
                <button type="button" className="tt-play" onClick={() => { const a = audioRef.current; if (!a) return; if (a.paused) void a.play().catch(() => undefined); else a.pause(); }} aria-label={playing ? ui.playerPause : ui.playerPlay}>
                  {playing ? <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="4" height="12" /><rect x="9" y="2" width="4" height="12" /></svg> : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z" /></svg>}
                  {playing ? ui.playerPause : ui.playerPlay}
                </button>
                <input className="tt-seek" type="range" min={0} max={Math.max(duration || lastTime, position, 0.1)} step={0.05} value={position} aria-label={ui.playerSeek} onChange={(e) => { if (audioRef.current) audioRef.current.currentTime = Number(e.target.value); }} />
              </div>
            )}

          <ol className="tt-lines" data-tool-output="transcript" aria-label={ui.resultTitle}>
            {shownLines.map((line, i) => (
              <li key={i} className={`tt-line${line.start < 3 ? " is-hook" : ""}`} style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
                {sourceUrl && hasSpeech ? (
                  <button type="button" className="tt-time" onClick={() => seekTo(line.start)} aria-label={formatMessage(ui.jumpToLine, { time: clock(line.start) })}><time dateTime={isoStamp(line.start)}>{clock(line.start)}</time></button>
                ) : <span className="tt-time"><time dateTime={isoStamp(line.start)}>{clock(line.start)}</time></span>}
                <span className="tt-text">{highlight(line.text, searchQuery)}</span>
              </li>
            ))}
          </ol>

          <div className="tt-actions">
            <button type="button" className="tt-btn tt-btn-quiet" data-shipsite-export="copy" onClick={copy} disabled={!hasSpeech}>{copied ? ui.toolCopied : ui.toolCopy}</button>
            {hasSpeech && (<>
              <button type="button" className="tt-btn tt-btn-quiet" onClick={() => download(`${base}.txt`, toTxt(lines), "text/plain")} data-shipsite-export="txt">{ui.toolDownloadTxt}</button>
              <button type="button" className="tt-btn tt-btn-quiet" onClick={() => download(`${base}.srt`, toSrt(lines), "application/x-subrip")} data-shipsite-export="srt">{ui.toolDownloadSrt}</button>
              <button type="button" className="tt-btn tt-btn-quiet" onClick={() => download(`${base}.vtt`, toVtt(lines), "text/vtt")} data-shipsite-export="vtt">{ui.toolDownloadVtt}</button>
            </>)}
          </div>
        </div>
      )}
      {sourceUrl && status !== "working" && (
        <audio ref={audioRef} className="tt-audio" src={sourceUrl} preload="metadata" onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setSourceUrl(null)} />
      )}
      <details className="ss-tool-more">
        <summary>{ui.toolMoreLabel}</summary>
        <div className="ss-tool-more-body">
          {ui.toolMoreBody ? <p className="tool-hint">{ui.toolMoreBody}</p> : null}
          <p className="tool-hint">{ui.toolMoreProA} <a href="/pricing/">{ui.toolMoreLink}</a>.</p>
        </div>
      </details>
      {status === "success" && waitOffer && (
        <PaywallMoments>
          <OfferCard
            offer={waitOffer}
            moment="result"
            title={ui.resultOfferTitle}
            bullets={[ui.resultOfferMinutes, ui.resultOfferDevice]}
          />
        </PaywallMoments>
      )}
      <span className="tt-lang" hidden data-language={language} />
    </section>
  );
}
