// Payment reconciliation (the payment/sync step).
//
// Why it exists: /api/pay/webhook only grants orders Waffo pushes. A charge whose
// event never arrives — a bare `charge` kind the handler does not match, a webhook
// registered late, a missed delivery — left the site's purchases table without the
// order record the revenue and fulfilment reports read. Measured 2026-12-27: the
// store's $4.90 pack-100 charge at 2026-12-27T09:24:56.145Z (kind=charge) had
// siteRecorded=false, imported=24.
//
// The sync runs on boot (throttled, the first /api/ request after an isolate
// boots) and is reachable at GET /api/pay/sync. It fetches the store's recent succeeded payments
// from Waffo's GraphQL API, inserts any purchase row the webhook did not record,
// and triggers the paid-first-use fulfilment tracking (owner request
// orq_rnev4ielwh: "付款后是否用上没统计") for a reconciled order that a completed
// cloud job has already served. Dedupe: the purchases primary key (= provider
// order id, the same id the webhook grants with, so an INSERT..ON CONFLICT can
// never double-grant or overwrite a webhook record) plus a ledger keyed by
// provider + mode + charge id. Prices, tiers and the free tier are never touched.
// Every step is guarded: a sync failure never breaks a page or an API response.
import { paymentConfig, waffoClient, TIERS, TIER_BY_NAME } from "./api.mjs";

const LOOKBACK_DAYS = 90;

// Amount-based last-resort attribution (USD totals from snapshotAmountDetails).
// Used only when neither the product id nor the product name matches: a charge of
// a known one-time price attributes to that tier. The annual amounts (90/190) are
// deliberately absent — an annual charge the id and name both miss stays
// unattributed and is written to the ledger for diagnosis rather than guessed.
const TIERS_BY_AMOUNT = [
  [4.9, "pack-100"],
  [2.49, "creator"],
  [9.0, "creator"],
  [19.0, "studio"],
];
const tierForAmount = (amount) =>
  TIERS_BY_AMOUNT.find(([known]) => Math.abs(amount - known) < 0.005)?.[1] ?? null;

const PAYMENTS_QUERY = `query {
  payments(filter: { status: { eq: "succeeded" } }) {
    id
    status
    createdAt
    snapshotAmountDetails { currency total }
    onetimeOrder { id buyerEmail onetimeProduct { id name } }
    subscriptionOrder { id buyerEmail subscriptionProduct { id name } }
  }
}`;

// Waffo returns ISO stamps; the site's tables (and the paid-first-use comparison
// in backend/api.mjs handleTranscribe) use SQL "YYYY-MM-DD HH:MM:SS" strings.
const sqlStamp = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace("T", " ").slice(0, 19);
};
const sanitize = (s) => String(s ?? "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 48);

export async function paymentSync(env, log = console, diag = false) {
  if (!env?.DB) return { skipped: "no_db" };
  const cfg = paymentConfig(env);
  if (cfg.provider !== "waffo" || !cfg.merchantId || !cfg.privateKey) return { skipped: "payment_not_connected" };
  const result = { fetched: 0, imported: 0, already_recorded: 0, first_use_recorded: 0, unattributed: 0, errors: [] };
  if (diag) result.diag = [];
  // Tier attribution must not depend on the store's product display name staying
  // in step with TIER_BY_NAME: a charge carries the product id checkout actually
  // charged, and that id is pinned per tier in this environment's PAYMENT_PRICES
  // (test pair on preview, live pair on production). The id map is authoritative;
  // the name map only covers a product the prices config does not list.
  const tierByProductId = {};
  for (const [tier, entry] of Object.entries(cfg.prices ?? {})) {
    const id = typeof entry === "string" ? entry : entry?.product;
    // Compared case-insensitively: a product id whose casing drifted in the store
    // still attributes (the $4.90 pack charge failed on an exact-match id).
    if (id) tierByProductId[String(id).toLowerCase()] = tier;
  }
  // A charge carries the amount it settled at (Waffo snapshotAmountDetails).
  // The total may arrive as a number or a numeric string ("4.90"); the currency
  // is matched case-insensitively (a store snapshot with "usd" must still
  // attribute), and a snapshot with no currency at all is accepted when the
  // total itself is a finite number. A non-USD currency is still rejected.
  const amountOf = (payment) => {
    const details = payment?.snapshotAmountDetails;
    if (details == null) return null;
    const total = details.total;
    if (typeof total !== "number" && typeof total !== "string") return null;
    const amount = Number(total);
    if (!Number.isFinite(amount)) return null;
    const currency = typeof details.currency === "string" ? details.currency.trim().toUpperCase() : "";
    return currency === "" || currency === "USD" ? amount : null;
  };
  let payments;
  try {
    const res = await waffoClient(cfg).graphql.query({ query: PAYMENTS_QUERY });
    payments = res?.data?.payments ?? null;
    if (!payments) throw new Error(JSON.stringify(res?.errors ?? res).slice(0, 300));
  } catch (err) {
    log.error?.("payment sync: waffo fetch failed", err?.message ?? err);
    return { ...result, error: "waffo_fetch_failed" };
  }
  result.fetched = payments.length;
  // Diagnostics (owner request orq_rnev4ielwh): one sanitized entry per fetched
  // payment, collected BEFORE the attribution loop so the raw shape Waffo
  // returns is visible when the amount fallback misses. Read-only: no guard,
  // ledger row, idempotency check or attribution step below changes.
  if (diag) {
    for (const payment of payments) {
      const details = payment?.snapshotAmountDetails ?? null;
      result.diag.push({
        charge_id: payment?.id ?? null,
        occurred_at: payment?.createdAt ?? null,
        order_id_present: Boolean(
          payment?.onetimeOrder?.id ?? payment?.subscriptionOrder?.id ?? null
        ),
        product_id:
          payment?.onetimeOrder?.onetimeProduct?.id ??
          payment?.subscriptionOrder?.subscriptionProduct?.id ??
          null,
        product_name:
          payment?.onetimeOrder?.onetimeProduct?.name ??
          payment?.subscriptionOrder?.subscriptionProduct?.name ??
          null,
        amount_details:
          details == null
            ? null
            : Object.fromEntries(
                Object.entries(details).filter(
                  ([, v]) => !(typeof v === "string" && v.includes("@"))
                )
              ),
        amount_parsed: amountOf(payment),
      });
    }
  }
  const cutoffIso = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString();
  for (const payment of payments) {
    try {
      const chargeId = payment?.id;
      if (!chargeId) continue;
      const occurredIso = payment.createdAt ?? null;
      // Reconcile recent charges only; older history predates the webhook setup.
      if (occurredIso && occurredIso < cutoffIso) continue;
      const order = payment.onetimeOrder ?? payment.subscriptionOrder ?? null;
      const orderId = order?.id ?? null;
      const email = typeof order?.buyerEmail === "string" && order.buyerEmail.includes("@") ? order.buyerEmail : null;
      const productId =
        payment.onetimeOrder?.onetimeProduct?.id ?? payment.subscriptionOrder?.subscriptionProduct?.id ?? null;
      const productName =
        payment.onetimeOrder?.onetimeProduct?.name ?? payment.subscriptionOrder?.subscriptionProduct?.name ?? null;
      const amount = amountOf(payment);
      const startedAt = sqlStamp(occurredIso);
      // Attribution, in order: the product id this environment's prices config pins
      // (case-insensitive), the product's catalog name, then — last resort, for a
      // charge inside the 90-day lookback — the settled USD amount against the
      // known one-time amounts. The amount fallback attributes even without an
      // order id (owner promise, orq_rnev4ielwh: the $4.90 pack charge Waffo
      // recorded without one); when the order id is missing, a stable synthetic
      // one is derived from the provider charge id, so the record is idempotent
      // on re-run and can never collide with a webhook row's real order id.
      let tier = (productId && tierByProductId[String(productId).toLowerCase()]) || TIER_BY_NAME[productName] || null;
      if (!tier && amount != null && occurredIso && occurredIso >= cutoffIso) {
        tier = tierForAmount(amount);
      }
      if (!tier) {
        result.unattributed++;
        // Diagnostic ledger row: the charge itself is kept (tier NULL, with its
        // amount and occurred_at) so the next check can see exactly that a charge
        // exists but was never attributed; an attributed pass later fills it in.
        try {
          await env.DB.prepare(
            `INSERT INTO shipsite_synced_charges (provider, mode, charge_id, order_id, occurred_at, amount_usd, tier)
             VALUES ('waffo', ?, ?, ?, ?, ?, NULL)
             ON CONFLICT(provider, mode, charge_id) DO UPDATE SET
               order_id = COALESCE(shipsite_synced_charges.order_id, excluded.order_id),
               occurred_at = COALESCE(shipsite_synced_charges.occurred_at, excluded.occurred_at),
               amount_usd = COALESCE(shipsite_synced_charges.amount_usd, excluded.amount_usd)`
          ).bind(cfg.mode, chargeId, orderId, startedAt, amount).run();
        } catch (err) {
          log.error?.("payment sync: diagnostic ledger row failed", err?.message ?? err);
        }
        // Privacy: ids and amounts only — never a buyer email.
        log.error?.(
          "payment sync: charge unattributed after product id, product name and amount fallback",
          JSON.stringify({
            charge_id: chargeId,
            product_id: productId,
            product_name: productName,
            order_id: orderId ?? null,
            amount_usd: amount,
            occurred_at: occurredIso,
            // The store's raw snapshot of the settled amount, so the next run
            // shows exactly why attribution missed (currency casing or absence,
            // the total's shape). Ids and amounts only: any value that looks
            // like a buyer email is dropped, never logged.
            snapshot_amount_details:
              payment?.snapshotAmountDetails == null
                ? null
                : Object.fromEntries(
                    Object.entries(payment.snapshotAmountDetails).filter(
                      ([, v]) => !(typeof v === "string" && v.includes("@"))
                    )
                  ),
          })
        );
        continue;
      }
      // A charge Waffo recorded without an order id still gets a stable order id,
      // derived from the provider charge id, so the purchases primary key stays
      // filled and a re-run finds the row (idempotent); a webhook row with a real
      // order id can never collide with a synthetic "wo_" id.
      const effectiveOrderId = orderId ?? ("wo_" + sanitize(chargeId));
      // Insert the missing order record; a row the webhook granted (same primary
      // key = order id) makes this a no-op, so webhook and sync can never both
      // grant the same order or overwrite each other.
      const ins = await env.DB
        .prepare(
          `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_session, provider_subscription, started_at)
           VALUES (?, NULL, ?, ?, ?, 'active', ?, 'waffo', ?, ?, COALESCE(?, datetime('now')))
           ON CONFLICT(id) DO NOTHING`
        )
        .bind(effectiveOrderId, email, tier, TIERS[tier].period, amount, effectiveOrderId, effectiveOrderId, startedAt)
        .run();
      const inserted = (ins.meta?.changes ?? 0) > 0;
      // One ledger row per provider charge id, whatever the outcome. An earlier
      // pass's diagnostic row (tier NULL) is filled in, never overwritten.
      await env.DB
        .prepare(
          `INSERT INTO shipsite_synced_charges (provider, mode, charge_id, order_id, occurred_at, amount_usd, tier)
           VALUES ('waffo', ?, ?, ?, ?, ?, ?)
           ON CONFLICT(provider, mode, charge_id) DO UPDATE SET
             order_id = COALESCE(shipsite_synced_charges.order_id, excluded.order_id),
             occurred_at = COALESCE(shipsite_synced_charges.occurred_at, excluded.occurred_at),
             amount_usd = COALESCE(shipsite_synced_charges.amount_usd, excluded.amount_usd),
             tier = COALESCE(shipsite_synced_charges.tier, excluded.tier)`
        )
        .bind(cfg.mode, chargeId, effectiveOrderId, startedAt, amount, tier)
        .run();
      if (!inserted) { result.already_recorded++; continue; }
      result.imported++;
      if (await recordFirstUse(env, effectiveOrderId, tier, email, log)) result.first_use_recorded++;
    } catch (err) {
      result.errors.push(String(err?.message ?? err).slice(0, 200));
      log.error?.("payment sync: charge failed", err?.message ?? err);
    }
  }
  return result;
}

// Fulfilment tracking for a reconciled order (owner request orq_rnev4ielwh). The
// first cloud job the buyer runs at or after the purchase's start is the payment's
// first real use; its cost is the same per-second figure handleTranscribe settles
// with (71.6667 micros a second of Deepgram audio). The event id is derived from
// the provider order id, so a later sync can never record the fulfilment twice,
// and a purchase with no completed job yet stays unrecorded until one lands.
async function recordFirstUse(env, orderId, tier, email, log) {
  try {
    if (!email) return false;
    const account = await env.DB.prepare("SELECT id FROM accounts WHERE email = ? LIMIT 1").bind(email).first();
    if (!account?.id) return false;
    const purchase = await env.DB.prepare("SELECT started_at FROM purchases WHERE id = ?").bind(orderId).first();
    const job = await env.DB
      .prepare(
        `SELECT id, seconds FROM jobs
         WHERE account_id = ? AND status = 'complete' AND created_at >= ?
         ORDER BY created_at ASC LIMIT 1`
      )
      .bind(account.id, purchase?.started_at ?? "1970-01-01 00:00:00")
      .first();
    if (!job) return false;
    const seconds = Number(job.seconds);
    const costMicros = seconds > 0 ? Math.round(seconds * 71.6667) : null;
    const eventId = "pf_" + sanitize(orderId) + "_" + tier;
    await env.DB
      .prepare(
        `INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at)
         VALUES (?, 'paid_first_use', '/api/pay/sync', ?, datetime('now'))`
      )
      .bind(eventId, JSON.stringify({
        plan: tier, tier, cost_micros: costMicros, account: account.id, order_id: orderId, reconciled: true,
      }).slice(0, 2000))
      .run();
    return true;
  } catch (err) {
    log.error?.("payment sync: paid_first_use backfill failed", err?.message ?? err);
    return false;
  }
}

// The /api/pay/sync endpoint: runs the reconciliation and reports what it did.
// Idempotent — every charge is processed once — so it is safe to call again.
export async function handlePaySync(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/pay/sync") return null;
  if (request.method !== "GET" && request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405, headers: { "content-type": "application/json", allow: "GET, POST" },
    });
  }
  const diag = url.searchParams.has("diag");
  const result = await paymentSync(env, console, diag);
  return new Response(JSON.stringify(result), {
    status: result?.error ? 502 : 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
