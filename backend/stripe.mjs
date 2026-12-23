// backend/stripe.mjs — Stripe path, the fallback provider. paymentConfig() selects
// Stripe only when a Stripe secret is actually bound in this environment AND no
// Waffo merchantId+privateKey is, so the checkout still opens a hosted page before
// Waffo is connected; with no Stripe key it never attempts a Stripe session. Waffo is primary
// whenever its keys are bound; its path lives in api.mjs. Keys come from the
// environment, never from code. Tiers the pricing contract repriced (Studio, Studio
// yearly, the minutes pack) have no Stripe price
// yet, so ensureStripeCatalog finds or creates them — tagged with this site's
// shipsite_project_id / shipsite_tier_id — and caches the ids in D1 (pay_catalog),
// so a checkout never pays for catalog lookups twice. A price is never edited: a
// repriced tier gets a new price, and the intro offer is a one-period coupon applied
// only to a customer who has never paid.

const STRIPE_API = "https://api.stripe.com/v1";

// The mode the charging key actually is (sk_live_/rk_live_ = live), not the
// environment's name alone.
function stripeEnv(env, cfg) {
  const key = cfg.stripeKey ?? null;
  const mode = key ? (/^(sk|rk)_live_/.test(key) ? "live" : "test") : cfg.mode;
  return { key, mode };
}

async function stripeCall(env, cfg, method, path, params) {
  const { key } = stripeEnv(env, cfg);
  if (!key) return { error: { message: "stripe_key_missing" } };
  // GET/HEAD must carry their params in the query string — a body on a GET is
  // refused by the runtime ("Request with a GET or HEAD method cannot have a
  // body") and the call never reaches Stripe.
  const asQuery = params && /^(GET|HEAD)$/.test(method) ? `?${new URLSearchParams(params).toString()}` : "";
  const res = await fetch(`${STRIPE_API}${path}${asQuery}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: asQuery || !params ? undefined : new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error) console.error("stripe_api", method, path, res.status, data?.error?.message ?? "");
  return data;
}

// ----- catalog (D1 cache over the Stripe catalog) -----

async function catalogRows(env, mode) {
  try {
    const { results } = await env.DB.prepare("SELECT tier, price_id FROM pay_catalog WHERE provider = 'stripe' AND mode = ?").bind(mode).all();
    return Object.fromEntries((results ?? []).map((r) => [r.tier, r.price_id]));
  } catch (err) {
    console.error("pay_catalog read failed", err?.message ?? err);
    return {};
  }
}

async function catalogPut(env, mode, tier, priceId) {
  try {
    await env.DB.prepare(
      `INSERT INTO pay_catalog (provider, mode, tier, price_id) VALUES ('stripe', ?, ?, ?)
       ON CONFLICT(provider, mode, tier) DO UPDATE SET price_id = excluded.price_id, updated_at = datetime('now')`
    ).bind(mode, tier, priceId).run();
  } catch (err) { console.error("pay_catalog write failed", err?.message ?? err); }
}

// The catalog entry the environment pins for a tier (string id or {price}).
function pinnedPrice(cfg, tier) {
  const entry = cfg.stripePrices[tier] ?? cfg.stripePrices[tier.replace(/-/g, "_")] ?? null;
  return typeof entry === "string" ? entry : entry?.price ?? null;
}

function priceMatches(price, tier, tiers) {
  const t = tiers[tier];
  if (!price || price.error || price.currency !== "usd" || price.active === false) return false;
  if (Number(price.unit_amount) !== Math.round(Number(t.amount) * 100)) return false;
  if (t.period === "once") return !price.recurring;
  return price.recurring?.interval === t.period && (price.recurring.interval_count ?? 1) === 1;
}

async function findOrCreatePrice(env, cfg, tier, tiers) {
  const t = tiers[tier];
  // 1. An id the environment pins is trusted only after validation — a price the
  //    contract has repriced or that no longer exists is replaced, never charged.
  const pinned = pinnedPrice(cfg, tier);
  if (pinned) {
    const price = await stripeCall(env, cfg, "GET", `/prices/${encodeURIComponent(pinned)}`);
    if (priceMatches(price, tier, tiers)) return price.id;
  }
  // 2. A product this site tagged in the catalog: reuse it and any matching price on
  //    it, so a re-run never duplicates products or prices.
  const meta = { project: cfg.project ?? "", tier };
  const found = await stripeCall(env, cfg, "GET", "/products", {
    "metadata[shipsite_project_id]": meta.project, "metadata[shipsite_tier_id]": tier, limit: "10",
  });
  const product = (found?.data ?? []).find((p) => !p.deleted);
  let productId = product?.id ?? null;
  if (productId) {
    const existing = await stripeCall(env, cfg, "GET", "/prices", { product: productId, currency: "usd", active: "true", limit: "20" });
    const match = (existing?.data ?? []).find((p) => priceMatches(p, tier, tiers));
    if (match) return match.id;
  } else {
    const made = await stripeCall(env, cfg, "POST", "/products", {
      name: `Tiktok Transcript ${t.name}`,
      "metadata[shipsite_project_id]": meta.project,
      "metadata[shipsite_tier_id]": tier,
    });
    if (!made?.id || made.error) return null;
    productId = made.id;
  }
  // 3. No matching price exists: make one at the contract amount.
  const params = { product: productId, currency: "usd", unit_amount: String(Math.round(Number(t.amount) * 100)) };
  if (t.period !== "once") {
    params["recurring[interval]"] = t.period;
    params["recurring[interval_count]"] = "1";
  }
  const price = await stripeCall(env, cfg, "POST", "/prices", params);
  return price?.id && !price.error ? price.id : null;
}

// All tiers (tier omitted) or one tier's Stripe price id, from the cache and — for a
// tier the cache misses — from the environment's pin or the Stripe catalog itself.
export async function ensureStripeCatalog(env, cfg, tiers, tier) {
  const { mode } = stripeEnv(env, cfg);
  const cached = await catalogRows(env, mode);
  const prices = { ...cached };
  const wanted = tier ? [tier] : Object.keys(tiers);
  await Promise.all(wanted.filter((id) => !cached[id]).map(async (id) => {
    try {
      const priceId = await findOrCreatePrice(env, cfg, id, tiers);
      if (priceId) {
        prices[id] = priceId;
        await catalogPut(env, mode, id, priceId);
      }
    } catch (err) { console.error("stripe catalog", id, err?.message ?? err); }
  }));
  return prices;
}

// The first-period intro offer: a coupon of (full − first) off, good for one billing
// period, created under an id derived from the intro price so a repriced offer never
// reuses a coupon sized for the old one.
async function ensureIntroCoupon(env, cfg, tier, intro, full) {
  const cents = Math.round(Number(intro.amount) * 100);
  const off = Math.round(Number(full) * 100) - cents;
  if (!intro || !Number.isFinite(off) || off <= 0) return null;
  const id = `intro_${tier}_${cents}_v1`;
  const existing = await stripeCall(env, cfg, "GET", `/coupons/${encodeURIComponent(id)}`);
  if (existing?.id && !existing.error) {
    if (existing.valid !== false && existing.amount_off === off && existing.duration === "once" && existing.currency === "usd") return existing.id;
    // A coupon cannot be edited; one left over sized for another intro amount is
    // deleted so the current offer can be created under the same id.
    const removed = await stripeCall(env, cfg, "DELETE", `/coupons/${encodeURIComponent(id)}`);
    if (!removed?.deleted) return null;
  } else if (existing?.error && existing.error.code !== "resource_missing") return null;
  const made = await stripeCall(env, cfg, "POST", "/coupons", {
    id, amount_off: String(off), currency: "usd", duration: "once", name: `First month $${(cents / 100).toFixed(2)}`,
  });
  return made?.id && !made.error ? made.id : null;
}

// ----- checkout: the buyer goes straight to Stripe's own hosted page (303) -----

export async function handleStripeCheckout(request, env, url, ctx) {
  const { cfg, wantsHtml, tier, account, firstTime, TIERS, INTRO, json, friendlyPage, baseUrl, recordCheckoutEvent } = ctx;
  const t = TIERS[tier];
  const couldNotStart = async (detail) => {
    if (wantsHtml) return friendlyPage(request, env, "Checkout could not start", "The payment provider did not open a checkout page. Try again in a moment.", "/pricing/");
    return json({ error: "checkout_failed", detail: detail ?? null }, 502);
  };
  const price = (await ensureStripeCatalog(env, cfg, TIERS, tier).catch(() => ({})))[tier] ?? null;
  if (!price) {
    await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "price_missing", plan: tier, mode: cfg.mode, provider: "stripe" });
    if (wantsHtml) return friendlyPage(request, env, "Checkout is not open yet", "Billing is being connected. The free tool still works without an account.", "/pricing/");
    return json({ error: "price_missing", plan: tier }, 503);
  }
  const form = {
    mode: t.period === "once" ? "payment" : "subscription",
    success_url: `${baseUrl(request, env)}/api/pay/return?plan=${encodeURIComponent(tier)}`,
    cancel_url: `${baseUrl(request, env)}/pricing/?canceled=1`,
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    "metadata[shipsite_project_id]": cfg.project ?? "",
    "metadata[shipsite_tier_id]": tier,
    "metadata[shipsite_period]": t.period,
    "metadata[shipsite_account_id]": account?.id ?? "",
    "metadata[shipsite_offer]": firstTime ? INTRO[tier]?.label ?? "" : "",
  };
  // A subscription's renewals arrive as invoice and subscription events without the
  // checkout session's metadata, so the session's metadata rides on the subscription
  // itself.
  if (form.mode === "subscription") {
    form["subscription_data[metadata][shipsite_project_id]"] = cfg.project ?? "";
    form["subscription_data[metadata][shipsite_tier_id]"] = tier;
    form["subscription_data[metadata][shipsite_period]"] = t.period;
    form["subscription_data[metadata][shipsite_account_id]"] = account?.id ?? "";
    form["subscription_data[metadata][shipsite_offer]"] = firstTime ? INTRO[tier]?.label ?? "" : "";
  }
  if (account?.email) form.customer_email = account.email;
  if (account?.id) form.client_reference_id = account.id;
  let couponId = null;
  let couponRejected = false;
  if (firstTime && INTRO[tier]) {
    couponId = await ensureIntroCoupon(env, cfg, tier, INTRO[tier], t.amount);
    if (couponId) form["discounts[0][coupon]"] = couponId;
  }
  let session = await stripeCall(env, cfg, "POST", "/checkout/sessions", form);
  if (session?.error && couponId) {
    // The intro coupon must never block checkout: if Stripe rejects the session while
    // the entry offer's coupon was attached, retry once without it before giving up.
    delete form["discounts[0][coupon]"];
    couponId = null;
    couponRejected = true;
    session = await stripeCall(env, cfg, "POST", "/checkout/sessions", form);
  }
  if (!session?.url) {
    await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "session_create_failed", plan: tier, mode: cfg.mode, provider: "stripe", detail: String(session?.error?.message ?? "").slice(0, 300) });
    return couldNotStart(session?.error?.message ?? null);
  }
  // checkout_started is recorded by the Worker only, after the provider accepted the
  // session; recovery then knows which plan's checkout this browser opened.
  await recordCheckoutEvent(env, "checkout_started", url.pathname, { tier, offer: couponId ? "creator-intro" : null, mode: cfg.mode, provider: "stripe", coupon_retry: couponRejected || undefined });
  return new Response(null, {
    status: 303,
    headers: {
      Location: session.url,
      "Cache-Control": "no-store",
      "Set-Cookie": `tt_left_plan=${tier}; Path=/; Max-Age=2592000; Secure; SameSite=Lax`,
    },
  });
}

// ----- billing portal (payment method, plan change, cancel) -----

export async function handleStripePortal(request, env, ctx) {
  const { cfg, account, baseUrl } = ctx;
  const { key } = stripeEnv(env, cfg);
  if (!key) return { error: "payment_not_connected" };
  let customer = null;
  const owned = await env.DB.prepare("SELECT provider_customer_id FROM accounts WHERE id = ?").bind(account.id).first().catch(() => null);
  if (owned?.provider_customer_id) customer = owned.provider_customer_id;
  if (!customer && account.email) {
    const found = await stripeCall(env, cfg, "GET", "/customers", { email: account.email, limit: "1" });
    customer = (found?.data ?? [])[0]?.id ?? null;
  }
  if (!customer) {
    const purchase = await env.DB.prepare(
      "SELECT provider_session FROM purchases WHERE (account_id = ? OR email = ?) AND status != 'incomplete' AND provider_session IS NOT NULL ORDER BY started_at DESC LIMIT 1"
    ).bind(account.id, account.email).first().catch(() => null);
    if (purchase?.provider_session) {
      const session = await stripeCall(env, cfg, "GET", `/checkout/sessions/${encodeURIComponent(purchase.provider_session)}`);
      customer = typeof session?.customer === "string" ? session.customer : session?.customer?.id ?? null;
    }
  }
  if (!customer) return { error: "no_customer" };
  const portal = await stripeCall(env, cfg, "POST", "/billing_portal/sessions", { customer, return_url: `${baseUrl}/pricing/?portal=1` });
  return portal?.url && !portal.error ? { url: portal.url } : { error: "portal_failed" };
}

// ----- webhook: verified, mode-checked, deduplicated, then recorded -----

function tierForPrice(env, cfg, priceIds) {
  const map = {};
  for (const [tier, entry] of Object.entries(cfg.stripePrices ?? {})) {
    const id = typeof entry === "string" ? entry : entry?.price;
    if (id) map[id] = tier;
  }
  return env.DB.prepare("SELECT tier, price_id FROM pay_catalog WHERE provider = 'stripe'").all()
    .then(({ results }) => {
      for (const r of results ?? []) if (r.price_id) map[r.price_id] = r.tier;
      for (const id of priceIds) if (id && map[id]) return map[id];
      return null;
    })
    .catch(() => null);
}

export async function handleStripeWebhook(request, env, cfg, ctx) {
  const { TIERS, json, recordCheckoutEvent } = ctx;
  if (!cfg.stripeKey && !env.PAYMENT_WEBHOOK_SECRET) return json({ error: "payment_not_connected" }, 503);
  if (!env.DB) return json({ error: "storage_unavailable" }, 500);
  const sig = request.headers.get("Stripe-Signature");
  if (!sig || !env.PAYMENT_WEBHOOK_SECRET) return json({ error: "bad_signature" }, 400);
  const raw = await request.text();
  const parts = Object.fromEntries(sig.split(",").map((s) => s.split("=")).filter((kv) => kv[0] === "t" || kv[0] === "v1"));
  if (!parts.t || !parts.v1) return json({ error: "bad_signature" }, 400);
  const mac = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.PAYMENT_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expect = [...new Uint8Array(await crypto.subtle.sign("HMAC", mac, new TextEncoder().encode(`${parts.t}.${raw}`)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  if (expect !== parts.v1) return json({ error: "bad_signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_payload" }, 400); }
  const eventMode = event.livemode ? "live" : "test";
  if (eventMode !== cfg.mode) return json({ received: true, mode_mismatch: true });
  // A redelivery is a no-op instead of a second entitlement grant.
  let fresh = false;
  const insert = () => env.DB.prepare("INSERT OR IGNORE INTO shipsite_webhook_events (mode, event_type, event_id) VALUES (?, ?, ?)").bind(eventMode, event.type, event.id).run();
  try {
    const r = await insert();
    fresh = Boolean(r.meta?.changes);
  } catch {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_webhook_events (mode TEXT NOT NULL, event_type TEXT NOT NULL, event_id TEXT NOT NULL, received_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (event_type, event_id, mode))"
    ).run();
    const r = await insert();
    fresh = Boolean(r.meta?.changes);
  }
  if (!fresh) return json({ received: true, duplicate: true });

  const obj = event.data?.object ?? {};
  const meta = { ...(obj?.metadata ?? {}) };
  // A subscription's own events carry its customer: the account is tied to it so the
  // billing portal can open on it later.
  if (typeof obj.customer === "string" && meta.shipsite_account_id) {
    await env.DB.prepare("UPDATE accounts SET provider_customer_id = ? WHERE id = ? AND provider_customer_id IS NULL")
      .bind(obj.customer, meta.shipsite_account_id).run().catch(() => {});
  }
  const validTier = (tier) => (tier && TIERS[tier] ? tier : null);
  const recordRevenue = async (name, tier, amount) => {
    try {
      await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?, ?, ?, ?, ?, NULL, NULL)")
        .bind("rev_" + crypto.randomUUID().replace(/-/g, "").slice(0, 20), name, "/api/pay/webhook",
          JSON.stringify({ plan: tier ?? null, amount_usd: amount ?? null, provider: "stripe", mode: eventMode }).slice(0, 2000),
          new Date().toISOString()).run();
    } catch (err) { console.error("revenue event not stored", err?.message ?? err); }
  };

  // A paid plan is granted by recording the purchase; a cancellation or refund ends
  // it. Return 2xx for anything verified; 5xx only on storage failure so Stripe
  // delivers again.
  const subEvents = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
  if (subEvents.includes(event.type)) {
    const tier = validTier(meta.shipsite_tier_id);
    if (!tier) return json({ received: true, unattributed: true });
    const endsAt = obj.cancel_at_period_end && obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : null;
    if (obj.status === "canceled") {
      await env.DB.prepare("UPDATE purchases SET status = 'canceled' WHERE provider_subscription = ?").bind(obj.id).run();
      return json({ received: true, plan: tier, status: "canceled" });
    }
    await env.DB.prepare(
      `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_subscription, offer, started_at, ends_at)
       VALUES (?, ?, NULL, ?, ?, 'active', NULL, 'stripe', ?, ?, datetime('now'), ?)
       ON CONFLICT(id) DO UPDATE SET status = 'active', plan = excluded.plan, ends_at = excluded.ends_at`
    ).bind(obj.id, meta.shipsite_account_id ?? null, tier, meta.shipsite_period ?? "month", obj.id, meta.shipsite_offer || null, endsAt).run();
    return json({ received: true, plan: tier });
  }
  if (event.type === "checkout.session.completed") {
    const tier = validTier(meta.shipsite_tier_id) ?? await tierForPrice(env, cfg, [(obj.line_items?.data ?? obj.lines?.data ?? [])[0]?.price]).catch(() => null);
    if (!tier) {
      await recordCheckoutEvent(env, "webhook_unattributed", "/api/pay/webhook", { type: event.type, session: obj.id ?? null });
      return json({ received: true, unattributed: true });
    }
    const amount = obj.currency === "usd" ? (obj.amount_total ?? 0) / 100 || null : null;
    const id = obj.subscription ?? obj.payment_intent ?? obj.id;
    const email = obj.customer_details?.email ?? obj.customer_email ?? null;
    await env.DB.prepare(
      `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_session, provider_subscription, offer, started_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, 'stripe', ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET status = 'active', plan = excluded.plan, email = COALESCE(excluded.email, purchases.email), amount_usd = COALESCE(excluded.amount_usd, purchases.amount_usd)`
    ).bind(id, meta.shipsite_account_id || null, email, tier, meta.shipsite_period ?? TIERS[tier].period, amount, obj.id, obj.subscription ?? obj.payment_intent ?? null, meta.shipsite_offer || null).run();
    await recordRevenue("purchase", tier, amount);
    return json({ received: true, plan: tier, amount_usd: amount });
  }
  if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
    // A renewal: the subscription's row moves forward; the amount paid refreshes the
    // record when the invoice is in USD.
    const amount = obj.currency === "usd" ? (obj.amount_paid ?? 0) / 100 || null : null;
    const endsAt = (obj.lines?.data ?? [])[0]?.period?.end ? new Date(obj.lines.data[0].period.end * 1000).toISOString() : null;
    if (obj.subscription) {
      await env.DB.prepare("UPDATE purchases SET status = 'active', amount_usd = COALESCE(?, amount_usd), ends_at = COALESCE(?, ends_at) WHERE provider_subscription = ? AND status != 'refunded'")
        .bind(amount, endsAt, obj.subscription).run();
    }
    return json({ received: true, renewal: Boolean(obj.subscription) });
  }
  if (event.type === "charge.refunded") {
    const tier = validTier(meta.shipsite_tier_id);
    const key = obj.payment_intent ?? obj.id;
    await env.DB.prepare("UPDATE purchases SET status = 'refunded' WHERE provider_subscription = ? OR id = ?").bind(key, key).run();
    await recordRevenue("refund", tier, obj.currency === "usd" ? (obj.amount_refunded ?? obj.amount ?? 0) / 100 || null : null);
    return json({ received: true, refunded: key });
  }
  return json({ received: true });
}

// GET /api/pay/status for the Stripe provider: what the checkout charges with, after
// the catalog (created on demand the first time) is settled.
export async function stripeStatus(env, cfg, tiers, json) {
  const { key, mode } = stripeEnv(env, cfg);
  let prices = {};
  try {
    prices = await ensureStripeCatalog(env, cfg, tiers);
  } catch (err) { console.error("stripe status catalog", err?.message ?? err); }
  return json({
    keysBound: Boolean(key),
    mode: key ? mode : cfg.mode,
    provider: "stripe",
    project: cfg.project,
    public_sales: cfg.publicSales,
    products: Object.fromEntries(Object.keys(tiers).map((tier) => [tier, prices[tier] ?? pinnedPrice(cfg, tier)]).filter(([, v]) => Boolean(v))),
  });
}
