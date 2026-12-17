// Server-only trial_task settlement: the production measurement of the product's
// actual use. One row per logical job goes into the existing shipsite_events table,
// written by the Worker itself at the points where this code made the entitlement
// decision — never from a browser, a lane, a page claim, a price or the current
// plan. "trial_task" is in WORKER_ONLY in events.mjs, so a browser POST to
// /api/_site/events with that name answers 400 bad_event: only the settlement
// below can write it. On-device (free-lane) transcription never reaches the
// server, so it settles nothing here — the page's own completion reporting stays
// the only signal for that lane, and the measurement gap it leaves is reported,
// never papered over with invented rows.

// Measurement under this policy is continuous and complete from this code's first
// deploy onward: every request that reaches the settled paths below is written.
// Rows carry it as covered_from; nothing before it is claimed.
const POLICY_START = "2026-12-17T00:00:00Z";

// The free tier's cloud allowance the Worker enforces per 30 days is zero
// (cloudAllowance grants only from purchases), so a free-access job's allowance
// is exactly 0; a paid job's is not a free limit and stays null.

/** evs_ + first 16 lowercase hex chars of SHA-256 of the UTF-8 JSON array
 *  ["trial_task", projectId, stableJobId] — stable per logical job, so
 *  INSERT OR IGNORE makes a replay or a retry write nothing new. */
export async function trialTaskEventId(projectId, stableJobId) {
  const bytes = new TextEncoder().encode(JSON.stringify(["trial_task", projectId, stableJobId]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "evs_" + hex.slice(0, 16);
}

/** The once-per-account marker behind trial_task's hit field: 1 only the first
 *  time an account reaches its free cloud allowance, 0 every time after. */
async function markFreeLimitHit(env, accountId) {
  if (!accountId) return 0;
  try {
    const r = await env.DB.prepare("INSERT OR IGNORE INTO trial_task_hits (account_id, hit_at) VALUES (?, ?)")
      .bind(accountId, new Date().toISOString()).run();
    return (r.meta?.changes ?? 0) > 0 ? 1 : 0;
  } catch (err) {
    console.error("trial_task hit marker not stored", err?.message ?? err);
    return 0;
  }
}

/**
 * Writes one trial_task row. Every unknown stays null (never inferred):
 * costMicros null when the provider's billing of the attempt is unknown,
 * seconds null when no delivery was metered.
 * @param {object} args
 * @param {string|null} args.projectId      SHIPSITE_PROJECT_ID — without it nothing is written (no attribution, no invented row).
 * @param {string} args.stableJobId         stable per logical job (the jobs row id, or account:Idempotency-Key at the quota wall).
 * @param {string|null} args.accountId      the account the entitlement was decided for (hit marker only; not stored in the row).
 * @param {"free"|"paid"} args.access       from the actual entitlement reserved, packs included.
 * @param {"ok"|"error"} args.outcome       ok only for a usable delivery.
 * @param {string|null} args.reason         the error code when outcome is error.
 * @param {number|null} args.costMicros     actual total USD millionths, retries included.
 * @param {number|null} args.seconds        the delivered audio seconds, when metered.
 * @param {boolean} args.hitReachedFreeLimit  true when a free-entitlement account reached its free limit here.
 */
export async function settleTrialTask(env, args) {
  const { projectId, stableJobId, accountId, access, outcome, reason = null, costMicros = null, seconds = null, hitReachedFreeLimit = false } = args ?? {};
  if (!env?.DB || !projectId || !stableJobId || (access !== "free" && access !== "paid") || (outcome !== "ok" && outcome !== "error")) return;
  try {
    const hit = hitReachedFreeLimit ? await markFreeLimitHit(env, accountId) : 0;
    const props = JSON.stringify({
      access,
      outcome,
      reason: outcome === "error" ? reason : null,
      cost_micros: costMicros,
      seconds,
      // The free tier's cloud allowance per 30 days (seconds) as the Worker enforces it.
      allowance_free_limit_per_30_days: access === "free" ? 0 : null,
      hit,
      covered_from: POLICY_START,
    }).slice(0, 2000);
    const eventId = await trialTaskEventId(projectId, stableJobId);
    await env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?, ?, ?, ?, ?, NULL, NULL)")
      .bind(eventId, "trial_task", "/api/transcribe", props, new Date().toISOString()).run();
  } catch (err) {
    // The measurement must never turn into an error the visitor sees.
    console.error("trial_task not stored", err?.message ?? err);
  }
}
