// The site's event collection: POST /api/_site/events (owner-accounts.md, "Events").
// The page's beacon (lib/analytics.ts) posts {name, path, props, sid}; the Worker keeps the row in D1.

const NAME = /^[a-z][a-z0-9_]{1,39}$/;
const SID = /^[a-f0-9]{16}$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 240;
// Only the Worker's own code writes these (owner-accounts.md): a payment the page reported is no payment.
const WORKER_ONLY = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);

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

/** Stores the event. env.DB is the site's D1; without one nothing can be kept and the beacon is answered 503. */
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
  if (!env.DB) return json(503, { error: "events_unavailable" });
  const visitor = (request.headers.get("x-shipsite-qa-visit") || request.headers.get("cf-connecting-ip") || "").slice(0, 80);
  try {
    if (visitor) {
      const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE visitor = ?1 AND occurred_at >= ?2").bind(visitor, since).first("n");
      if (Number(count) >= RATE_MAX) return json(429, { error: "rate_limited" });
    }
    const id = "evt_" + hex(16);
    const occurredAt = new Date().toISOString();
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(id, event.name, event.path, event.props, occurredAt, event.sid, visitor).run();
    if (Math.random() < 0.02) {
      const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
      await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?1").bind(cutoff).run();
    }
  } catch (e) {
    return json(503, { error: "events_unavailable" });
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
