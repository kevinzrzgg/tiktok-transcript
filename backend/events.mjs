// The site's event collection: POST /api/_site/events (owner-accounts.md, "Events").
// The page's beacon (lib/analytics.ts) posts {name, path, props, sid}; the Worker keeps the row in D1.

const NAME = /^[a-z][a-z0-9_]{1,39}$/;
const SID = /^[a-f0-9]{16}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 240;
// Only the Worker's own code writes these (owner-accounts.md): a payment the page reported is no payment.
// trial_task is the server-only production measurement (backend/trial-task.mjs):
// a browser posting that name is rejected here — 400 bad_event, never stored.
const WORKER_ONLY = new Set(["purchase", "refund", "checkout_started", "checkout_completed", "trial_task"]);

function hex(n) {
  let out = "";
  for (let i = 0; i < n; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

/** One event row from a page, or null when it is not one. */
export function readEvent(payload, mode) {
  if (!payload || typeof payload !== "object") return null;
  const name = typeof payload.name === "string" ? payload.name : "";
  const path = typeof payload.path === "string" ? payload.path : "";
  if (!NAME.test(name) || WORKER_ONLY.has(name)) return null;
  if (!path.startsWith("/") || path.length > 512 || path.startsWith("//")) return null;
  const props = payload.props && typeof payload.props === "object" && !Array.isArray(payload.props) ? payload.props : {};
  let propsText;
  try { propsText = JSON.stringify(props); } catch (e) { return null; }
  if (propsText.length > 2000) return null;
  let sid = "";
  if (mode === "session" && typeof payload.sid === "string" && SID.test(payload.sid)) sid = payload.sid;
  return { name, path, props: propsText, sid };
}

const CREATE_TABLE = `-- The site's event collection (owner-accounts.md, "Events"): one row per event the page's beacon posts.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT,
  visitor TEXT
);
CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS shipsite_events_visitor_time ON shipsite_events (visitor, occurred_at)`;

/** Stores the event. env.DB is the site's D1; a database without the table gets it created; a store that fails is logged, never shown to the visitor as an error. */
export async function handleEvents(request, env) {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  let payload;
  try {
    const text = await request.text();
    if (text.length > 8000) return json(413, { error: "too_large" });
    payload = JSON.parse(text);
  } catch (e) {
    return json(400, { error: "bad_json" });
  }
  const mode = env.SHIPSITE_ANALYTICS_MODE === "session" ? "session" : "aggregate";
  const event = readEvent(payload, mode);
  if (!event) return json(400, { error: "bad_event" });
  const visitor = (request.headers.get("x-shipsite-qa-visit") || request.headers.get("cf-connecting-ip") || "").slice(0, 80);
  if (env.DB) {
    try {
      if (visitor) {
        try {
          const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
          const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE visitor = ?1 AND occurred_at >= ?2").bind(visitor, since).first("n");
          if (Number(count) >= RATE_MAX) return json(429, { error: "rate_limited" });
        } catch (e) {
          // A database without the table yet: not a limit hit — create the table below and keep the event.
          await env.DB.prepare(CREATE_TABLE).run();
        }
      }
      const id = "evt_" + hex(16);
      const occurredAt = new Date().toISOString();
      const insert = () => env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
        .bind(id, event.name, event.path, event.props, occurredAt, event.sid, visitor).run();
      try {
        await insert();
      } catch (e) {
        // A database missing the table (a fresh one, migrations not yet applied): create it, then keep the event.
        await env.DB.prepare(CREATE_TABLE).run();
        await insert();
      }
      if (Math.random() < 0.02) {
        const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
        await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?1").bind(cutoff).run();
      }
    } catch (e) {
      // The beacon is fire-and-forget: a store that cannot keep this event must never
      // turn into an error the page's visitor sees. Log it and let the page go on.
      console.error("shipsite events: not stored", e?.message || e);
    }
  } else {
    console.error("shipsite events: no database binding, event not stored");
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/** The last 7 days' real results: rows of the "result" event the task observer posts when a transcript finishes. No database (or a failed read) answers null, which the page shows as "No results counted yet", never a number. */
export async function handleResultsCount(request, env) {
  if (request.method !== "GET") return json(405, { error: "method_not_allowed" });
  if (!env.DB) return new Response(JSON.stringify({ last7Days: null }), { headers: { "content-type": "application/json" } });
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name = 'result' AND occurred_at >= ?1").bind(since).first("n");
    return new Response(JSON.stringify({ last7Days: Number(row) || 0 }), { headers: { "content-type": "application/json", "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    console.warn(`results-count-unavailable: ${e?.message ?? e}`);
    return new Response(JSON.stringify({ last7Days: null }), { headers: { "content-type": "application/json" } });
  }
}
