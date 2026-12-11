// The site's own API routes, imported by worker.mjs. Every route answers
import { handleEvents, handleResultsCount } from "./events.mjs";
// honestly when the owner has not connected its service yet.
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
const id = () => crypto.randomUUID();
// A small on-site page for a flow the owner has not connected yet (billing, Google
// sign-in): a browser following a link must never land on bare JSON it cannot read.
const friendlyPage = (request, env, title, message, backHref) => {
  const base = baseUrl({ url: "https://x/" }, env);
  const back = new URL(backHref, base).toString();
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#faf9f7;color:#1a1a1a;display:grid;place-items:center;min-height:100vh}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .75rem}p{margin:0 0 1.5rem;line-height:1.6;color:#444}a{color:#1a1a1a;font-weight:600}</style></head><body><main><h1>${title}</h1><p>${message}</p><a href="${back}">Back to the site</a></main></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
};

// ----- accounts and sessions -----
async function hashToken(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const cookieName = "tt_session";
function readCookie(request) {
  const m = /(?:^|;\s*)tt_session=([^;]+)/.exec(request.headers.get("Cookie") ?? "");
  return m ? decodeURIComponent(m[1]) : null;
}
export async function currentAccount(request, env) {
  if (!env.DB || !readCookie(request)) return null;
  const row = await env.DB.prepare(
    `SELECT a.id, a.email, a.provider_customer_id FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > datetime('now')`
  ).bind(await hashToken(readCookie(request))).first();
  return row ?? null;
}
async function activePurchase(env, accountId, email) {
  if (!env.DB) return null;
  const row = await env.DB.prepare(
    `SELECT plan, period, status, ends_at FROM purchases WHERE status IN ('active','trialing') AND (account_id = ? OR (email IS NOT NULL AND email = ?)) ORDER BY started_at DESC LIMIT 1`
  ).bind(accountId ?? "", email ?? "").first();
  if (row && row.ends_at && row.ends_at < new Date().toISOString()) return null;
  return row ?? null;
}
export async function planFor(request, env) {
  const account = await currentAccount(request, env);
  const purchase = await activePurchase(env, account?.id, null);
  return { account, plan: purchase?.plan ?? "free" };
}

function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function safeNext(value) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
function baseUrl(request, env) {
  // The host the visitor is on is always reachable by that visitor. A configured
  // site URL may be a host the visitor cannot resolve (e.g. an internal preview
  // host), which strands the browser on chrome-error://chromewebdata.
  return new URL(request.url).origin;
}

async function handleAuth(request, env, url) {
  const p = url.pathname;
  if (p === "/api/auth/config") {
    return json({ ready: googleReady(env), sign_in_ready: googleReady(env), methods: googleReady(env) ? ["google"] : [] });
  }
  if (p === "/api/auth/me") {
    const account = await currentAccount(request, env);
    if (!account) return json({ signed_in: false, plan: "free" }, 401);
    const purchase = await activePurchase(env, account.id, account.email);
    return json({ signed_in: true, email: account.email, plan: purchase?.plan ?? "free", period: purchase?.period ?? null, subscription: Boolean(purchase && purchase.period !== "once") });
  }
  if (p === "/api/auth/logout") {
    const token = readCookie(request);
    if (token && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hashToken(token)).run();
    return new Response(null, { status: 204, headers: { "Set-Cookie": `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }
  // Graceful landing for the sign-in flow when Google is not connected yet or the
  // callback failed (owner request: never Google's raw error page).
  if (p === "/api/auth/google/error") {
    if (!googleReady(env)) {
      return friendlyPage(request, env, "Sign-in is not open yet", "We are finishing the Google sign-in connection. The free tool still works without an account.", "/");
    }
    const next = safeNext(url.searchParams.get("next"));
    const retry = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
    const page = friendlyPage(
      request,
      env,
      "Sign-in did not finish",
      "Google sign-in did not finish. Try again, or go back home. The free tool still works without an account.",
      "/",
    );
    const html = await page.text();
    return new Response(html.replace("</main>", `<p><a href="${retry}">Try sign-in again</a></p></main>`), { status: 200, headers: page.headers });
  }
  if (!googleReady(env)) {
    // A browser pressing Sign in while the Google connection is not finished gets
    // the friendly on-site page, never bare JSON; API callers keep the JSON error.
    if (request.headers.get("Accept")?.includes("text/html")) {
      return friendlyPage(request, env, "Sign-in is not open yet", "We are finishing the Google sign-in connection. The free tool still works without an account.", "/");
    }
    return json({ error: "google_auth_not_configured" }, 409);
  }
  if (p === "/api/auth/google/start") {
    if (request.headers.get("Accept")?.includes("text/html")) {
      // A state and a nonce tie the callback to this browser and to this one
      // request; both come back on the cookie and must match.
      const state = id();
      const nonce = id();
      const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      redirect.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: `${baseUrl(request, env)}/api/auth/google/callback`,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        prompt: "select_account",
        login_hint: url.searchParams.get("hint") ?? "",
      }).toString();
      const next = url.searchParams.get("next") ?? "/";
      // A redirect built by hand: Response.redirect() hands back a Response
      // whose headers are immutable, so the cookie could never be set and the
      // route threw on production (2026-12-10).
      return new Response(null, {
        status: 302,
        headers: { Location: redirect.toString(), "Cache-Control": "no-store", "Set-Cookie": `tt_oauth=${state}.${nonce}.${encodeURIComponent(next)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` },
      });
    }
    return json({ error: "google_auth_not_configured" }, 409);
  }
  // callback
  // The callback is only ever reached by a browser navigation from Google, so
  // every failure redirects to the friendly on-site error page, never bare JSON.
  const code = url.searchParams.get("code");
  const saved = /(?:^|;\s*)tt_oauth=([^;]+)/.exec(request.headers.get("Cookie") ?? "")?.[1];
  // "<state>.<nonce>.<url-encoded next>": state and nonce never hold a dot.
  const match = saved ? /^([^.]+)\.([^.]+)\.(.*)$/.exec(saved) : null;
  const [state, nonce, nextRaw] = match ? [match[1], match[2], decodeURIComponent(match[3])] : [];
  const next = nextRaw && nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";
  const authError = () => {
    const q = next ? `?next=${encodeURIComponent(next)}` : "";
    return new Response(null, { status: 302, headers: { Location: new URL(`/api/auth/google/error${q}`, baseUrl(request, env)).toString(), "Cache-Control": "no-store" } });
  };
  if (!code || !state || url.searchParams.get("state") !== state) return authError();
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${baseUrl(request, env)}/api/auth/google/callback`, grant_type: "authorization_code" }),
  });
  const tokens = await tokenRes.json();
  if (!tokens.id_token) return authError();
  let payload = tokens.id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  payload += "=".repeat((4 - (payload.length % 4)) % 4);
  let claims;
  try {
    claims = JSON.parse(atob(payload));
  } catch {
    return authError();
  }
  // The id_token is read from Google's own token endpoint over TLS; its claims
  // are checked before an account is opened on them.
  const now = Math.floor(Date.now() / 1000);
  if (
    claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com"
  ) return authError();
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return authError();
  if (typeof claims.exp !== "number" || claims.exp < now) return authError();
  if (claims.nonce !== nonce) return authError();
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || !claims.email.includes("@")) return authError();
  const token = id();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO accounts (id, email, google_sub) VALUES (?, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email")
      .bind(claims.sub, claims.email, claims.sub),
    env.DB.prepare("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))")
      .bind(await hashToken(token), claims.sub),
    env.DB.prepare("UPDATE purchases SET account_id = ? WHERE email = ? AND account_id IS NULL").bind(claims.sub, claims.email),
  ]);
  // Only a path on this site is followed after sign-in, never another host.
  const dest = new URL(next, baseUrl(request, env));
  return new Response(null, {
    status: 302,
    headers: {
      Location: dest.toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": `${cookieName}=${token}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

// ----- payments (Stripe) -----
function paymentConfig(env) {
  const mode = env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
  const key = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  const prices = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_PRICES : env.PAYMENT_TEST_PRICES;
  return { mode, key, prices: safeParse(prices) ?? {}, publicSales: env.PUBLIC_SALES_ALLOWED === "true" };
}
const safeParse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const TIERS = {
  pro: { name: "Pro", amount: 9, period: "month", minutes: 200 },
  studio: { name: "Studio", amount: 19, period: "month", minutes: 600 },
  "pro-annual": { name: "Pro (yearly)", amount: 90, period: "year", minutes: 200 },
  "studio-annual": { name: "Studio (yearly)", amount: 190, period: "year", minutes: 600 },
  // One-time pack: no renewal, its minutes never expire.
  "pack-100": { name: "100 minutes", amount: 2.9, period: "once", minutes: 100, one_time: true },
};
// The intro offer: a first-time customer's first billing period at a lower price. The
// coupon (one period, amount off the full price) is applied only to an account that has
// never paid, so a buyer who cancels does not get it again.
const INTRO = { pro: { amount: 1, cents: 100, label: "$1 for your first month, for new customers only" } };
async function hasEverPaid(env, accountId) {
  const row = await env.DB.prepare("SELECT id FROM purchases WHERE account_id = ? AND status != 'incomplete' LIMIT 1").bind(accountId).first();
  return Boolean(row);
}
function stripeHeaders(cfg) {
  return { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/x-www-form-urlencoded" };
}

async function stripe(env, method, path, params) {
  const cfg = paymentConfig(env);
  if (!cfg.key) return null;
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: stripeHeaders(cfg),
    body: params ? new URLSearchParams(params) : undefined,
  });
  return res.json();
}

// First invoice is INTRO.cents; later renewals stay the full price (duration once).
async function ensureIntroCoupon(env, tier) {
  const intro = INTRO[tier];
  const full = TIERS[tier]?.amount;
  const off = Math.round(Number(full) * 100) - (intro?.cents ?? 0);
  if (!intro || !Number.isFinite(off) || off <= 0) return null;
  const id = `intro_${tier}_${intro.cents}_v2`;
  const existing = await stripe(env, "GET", `/coupons/${encodeURIComponent(id)}`);
  if (existing?.id && existing.valid !== false && existing.amount_off === off && existing.duration === "once" && existing.currency === "usd") return existing.id;
  // A coupon id cannot be edited. A leftover sized for another intro amount is
  // deleted so the $1 coupon can be created under the same id.
  if (existing?.id && !existing.error) {
    const removed = await stripe(env, "DELETE", `/coupons/${encodeURIComponent(id)}`);
    if (!removed?.deleted) return null;
  }
  const made = await stripe(env, "POST", "/coupons", {
    id,
    amount_off: String(off),
    currency: "usd",
    duration: "once",
    name: `First month $${(intro.cents / 100).toFixed(0)}`,
  });
  return made?.id && !made.error ? made.id : null;
}
async function handlePay(request, env, url) {
  const cfg = paymentConfig(env);
  const p = url.pathname;
  const wantsHtml = request.headers.get("Accept")?.includes("text/html");
  if (p === "/api/pay/plan") {
    const prices = cfg.prices;
    const pro = TIERS.pro;
    const intro = INTRO.pro;
    return json({
      plans: Object.entries(TIERS).map(([id, t]) => ({ id, ...t, intro: INTRO[id]?.amount ?? null })),
      free: { minutes: 10, max_video_minutes: 10 }, mode: cfg.mode, public_sales: cfg.publicSales,
      offers: Object.keys(INTRO).filter((id) => prices[id]).map((id) => ({ tier: id, ...INTRO[id] })),
      // The entry offer the wait and limit cards render. Amounts are the catalog
      // (TIERS / INTRO), never a price written on the page.
      entry_offer: {
        id: "pro-intro",
        tier_id: "pro",
        name: pro.name,
        price_usd: pro.amount,
        intro_price_usd: intro.amount,
        period: pro.period,
        checkout_path: "/api/pay/checkout?plan=pro",
        plans_path: "/pricing/",
        terms: intro.label,
        free_seconds: 180,
        paid_seconds: 20,
        free_max_video_minutes: 10,
        paid_max_video_minutes: 60,
        wait_offer_after_seconds: 20,
      },
    });
  }
  if (p === "/api/pay/status") {
    return json({ keysBound: Boolean(cfg.key), mode: cfg.key ? (/^(sk|rk)_live_/.test(cfg.key) ? "live" : "test") : cfg.mode, project: env.SHIPSITE_PROJECT_ID ?? null, products: Object.fromEntries(Object.entries(cfg.prices).map(([tier, v]) => [tier, typeof v === "string" ? v : v?.price ?? v?.product])) });
  }
  if (p === "/api/pay/webhook") {
    if (!cfg.key && !env.PAYMENT_WEBHOOK_SECRET) return json({ error: "payment_not_connected" }, 503);
    const sig = request.headers.get("Stripe-Signature");
    if (!sig || !env.PAYMENT_WEBHOOK_SECRET) return json({ error: "bad_signature" }, 400);
    const raw = await request.text();
    const parts = sig.split(",").map((s) => s.split("=")).filter((s) => s[0] === "t" || s[0] === "v1");
    const t = parts.find((s) => s[0] === "t")?.[1];
    const v1 = parts.find((s) => s[0] === "v1")?.[1];
    const mac = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.PAYMENT_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expect = [...new Uint8Array(await crypto.subtle.sign("HMAC", mac, new TextEncoder().encode(`${t}.${raw}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (expect !== v1) return json({ error: "bad_signature" }, 400);
    const event = JSON.parse(raw);
    const obj = event.data?.object ?? {};
    const meta = { ...(obj?.metadata ?? {}) };
    // A subscription's own events (renewed, cancelled at period end, deleted) carry its
    // customer: the account is tied to that customer so the billing portal can open on it.
    if (typeof obj.customer === "string" && meta.shipsite_account_id) {
      await env.DB.prepare("UPDATE accounts SET provider_customer_id = ? WHERE id = ? AND provider_customer_id IS NULL").bind(obj.customer, meta.shipsite_account_id).run();
    }
    const subEvents = ["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
    if (subEvents.includes(event.type)) {
      const subTier = meta.shipsite_tier_id ?? Object.keys(cfg.prices).find((k) => JSON.stringify(obj.items?.data ?? []).includes(typeof cfg.prices[k] === "string" ? cfg.prices[k] : cfg.prices[k]?.price));
      if (!subTier) return json({ received: true, unattributed: true });
      const subStatus = obj.status === "canceled" ? "canceled" : ["active", "trialing", "past_due", "unpaid"].includes(obj.status) ? "active" : "active";
      const endsAt = obj.cancel_at_period_end && obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : null;
      if (subStatus === "canceled") {
        await env.DB.prepare("UPDATE purchases SET status = 'canceled' WHERE provider_subscription = ?").bind(obj.id).run();
        return json({ received: true, plan: subTier, status: "canceled" });
      }
      await env.DB.prepare(
        `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_subscription, offer, started_at, ends_at)
         VALUES (?, ?, ?, ?, ?, 'active', NULL, 'stripe', ?, NULL, datetime('now'), ?)
         ON CONFLICT(id) DO UPDATE SET status = 'active', ends_at = excluded.ends_at`
      ).bind(obj.id, meta.shipsite_account_id ?? null, null, subTier, meta.shipsite_period ?? "month", obj.id, endsAt).run();
      const renewed = await env.DB.prepare("UPDATE purchases SET status = 'active', ends_at = ? WHERE provider_subscription = ? AND status != 'refunded'").bind(endsAt, obj.id).run();
      void renewed;
      return json({ received: true, plan: subTier });
    }
    const tier = meta.shipsite_tier_id ?? Object.keys(cfg.prices).find((k) => JSON.stringify(obj).includes(typeof cfg.prices[k] === "string" ? cfg.prices[k] : cfg.prices[k]?.price));
    if (!tier) return json({ received: true, unattributed: true });
    const status = obj.status ?? "complete";
    const amount = (obj.amount_total ?? obj.amount_paid ?? 0) / 100 || null;
    const row = {
      id: obj.id ?? obj.subscription ?? id(),
      account_id: meta.shipsite_account_id ?? null,
      email: obj.customer_details?.email ?? obj.customer_email ?? null,
      plan: tier,
      period: meta.shipsite_period ?? "month",
      status: ["active", "trialing", "complete", "paid", "succeeded"].includes(status) ? "active" : status === "canceled" || status === "expired" ? "canceled" : status,
      amount_usd: amount,
      provider: "stripe",
      provider_subscription: obj.subscription ?? obj.id ?? null,
      offer: meta.shipsite_offer ?? null,
    };
    if (event.type.startsWith("customer.subscription.deleted") || event.type === "charge.refunded") row.status = "refunded";
    await env.DB.prepare(
      `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_subscription, offer, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, account_id = COALESCE(excluded.account_id, purchases.account_id)`
    ).bind(row.id, row.account_id, row.email, row.plan, row.period, row.status, row.amount_usd, row.provider, row.provider_subscription, row.offer).run();
    return json({ received: true, plan: tier, amount_usd: amount });
  }
  if (p === "/api/pay/checkout") {
    // A browser coming from a pricing CTA lands on Stripe's own hosted checkout page
    // (303 to session.url) or, when billing is not connected yet, on a small friendly
    // page — never a bare JSON error the browser cannot show.
    const tier = url.searchParams.get("plan");
    if (!cfg.publicSales || !TIERS[tier]) return json({ error: "plan_not_for_sale", plan: tier }, 402);
    if (!cfg.key) {
      if (wantsHtml) return friendlyPage(request, env, "Checkout is not open yet", "Billing is being connected. The free tool still works without an account.", "/pricing/");
      return json({ error: "payment_not_connected" }, 503);
    }
    const account = await currentAccount(request, env);
    // With Google sign-in bound, a buyer signs in first (the identity checkpoint) and
    // comes straight back to this checkout; without it, Stripe Checkout itself takes
    // the buyer's email and the purchase is kept by that email, so checkout still
    // reaches Stripe's own hosted page.
    const guest = !account && !googleReady(env);
    if (!account && !guest) {
      const next = encodeURIComponent(`/api/pay/checkout?plan=${encodeURIComponent(tier)}`);
      if (wantsHtml) return new Response(null, { status: 302, headers: { Location: new URL(`/api/auth/google/start?next=${next}`, baseUrl(request, env)).toString(), "Cache-Control": "no-store" } });
      return json({ error: "sign_in_required" }, 401);
    }
    const entry = cfg.prices[tier];
    const price = typeof entry === "string" ? entry : entry?.price;
    if (!price) return json({ error: "price_missing", plan: tier }, 503);
    // The buyer gets a Stripe customer once, kept on the account: the subscription is
    // attached to it and the billing portal (manage, cancel) opens on it.
    let customer = account?.provider_customer_id;
    if (!customer && account) {
      const c = await fetch("https://api.stripe.com/v1/customers", {
        method: "POST", headers: stripeHeaders(cfg),
        body: new URLSearchParams({ email: account.email, "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID ?? "", "metadata[shipsite_account_id]": account.id }),
      });
      const cj = await c.json();
      if (!cj.id) return json({ error: "checkout_failed", detail: cj.error?.message ?? "customer_failed" }, 502);
      customer = cj.id;
      await env.DB.prepare("UPDATE accounts SET provider_customer_id = ? WHERE id = ?").bind(customer, account.id).run();
    }
    const tierDef = TIERS[tier];
    const oneTime = Boolean(tierDef.one_time);
    const firstTime = !oneTime && Boolean(INTRO[tier]) && !(account ? await hasEverPaid(env, account.id) : false);
    let introCoupon = null;
    if (firstTime) {
      introCoupon = await ensureIntroCoupon(env, tier);
      if (!introCoupon) return json({ error: "checkout_failed" }, 502);
    }
    const form = {
      mode: oneTime ? "payment" : "subscription", "line_items[0][price]": price, "line_items[0][quantity]": "1",
      success_url: `${baseUrl(request, env)}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${baseUrl(request, env)}/pricing/`,
      "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID ?? "", "metadata[shipsite_tier_id]": tier, "metadata[shipsite_account_id]": account?.id ?? "",
      "metadata[shipsite_period]": tierDef.period, "metadata[shipsite_offer]": firstTime ? INTRO[tier].label : "",
    };
    if (customer) form.customer = customer;
    if (oneTime) {
      form["payment_intent_data[metadata][shipsite_tier_id]"] = tier;
      form["payment_intent_data[metadata][shipsite_account_id]"] = account?.id ?? "";
    } else {
      form["subscription_data[metadata][shipsite_project_id]"] = env.SHIPSITE_PROJECT_ID ?? "";
      form["subscription_data[metadata][shipsite_tier_id]"] = tier;
      form["subscription_data[metadata][shipsite_account_id]"] = account?.id ?? "";
      form["subscription_data[metadata][shipsite_period]"] = tierDef.period;
    }
    if (firstTime) form["discounts[0][coupon]"] = introCoupon;
    const session = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: stripeHeaders(cfg),
      body: new URLSearchParams(form),
    });
    const s = await session.json();
    if (!s.url) return json({ error: "checkout_failed", detail: s.error?.message ?? null }, 502);
    return Response.redirect(s.url, 303);
  }
  if (p === "/api/pay/return") {
    const sessionId = url.searchParams.get("session_id");
    return new Response(null, { status: 302, headers: { Location: new URL("/pricing/?paid=1", baseUrl(request, env)).toString(), ...(sessionId ? { "Set-Cookie": `tt_order=${sessionId}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax` } : {}) } });
  }
  if (p === "/api/pay/portal") {
    const account = await currentAccount(request, env);
    if (!account && googleReady(env)) {
      if (wantsHtml) return Response.redirect(new URL(`/api/auth/google/start?next=${encodeURIComponent("/api/pay/portal")}`, baseUrl(request, env)).toString(), 302);
      return json({ error: "sign_in_required" }, 401);
    }
    let customer = null;
    if (account) {
      const subRow = await env.DB.prepare("SELECT provider_customer FROM purchases WHERE account_id = ? AND provider_customer IS NOT NULL ORDER BY started_at DESC LIMIT 1").bind(account.id).first().catch(() => null);
      customer = account.provider_customer_id ?? subRow?.provider_customer ?? null;
    } else {
      // No sign-in on the site: the buyer's own checkout session (kept in the tt_order
      // cookie from the return) names the Stripe customer to open the portal for.
      const sid = (request.headers.get("Cookie") ?? "").match(/(?:^|;\s*)tt_order=([^;]+)/)?.[1] ?? null;
      if (sid) {
        const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sid)}`, { method: "GET", headers: stripeHeaders(cfg) });
        const j = await r.json().catch(() => ({}));
        if (j.payment_status === "paid") customer = j.customer ?? null;
      }
    }
    if (!customer) {
      // Nobody to open the portal for: a browser goes back to the pricing page, which says so.
      if (wantsHtml) return Response.redirect(new URL("/pricing/?no_subscription=1", baseUrl(request, env)).toString(), 302);
      return json({ error: "no_subscription" }, 404);
    }
    const portal = await fetch("https://api.stripe.com/v1/billing_portal/sessions", { method: "POST", headers: stripeHeaders(cfg), body: new URLSearchParams({ customer, return_url: `${baseUrl(request, env)}/pricing/` }) });
    const s = await portal.json();
    if (!s.url) return json({ error: "portal_failed" }, 502);
    return wantsHtml ? Response.redirect(s.url, 302) : json({ url: s.url, provider: "stripe" });
  }
  return json({ error: "not_found" }, 404);
}

// ----- transcription (Deepgram) -----
async function handleTranscribe(request, env, url) {
  if (!env.DEEPGRAM_API_KEY) return json({ error: "deepgram_not_connected" }, 503);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "sign_in_required" }, 401);
  const purchase = await activePurchase(env, account.id, account.email);
  if (!purchase) return json({ error: "upgrade_required", free_cloud_minutes: 0 }, 402);
  const m = url.pathname.match(/^\/api\/transcribe\/([^/]+)$/);
  if (request.method === "GET" && m) {
    const job = await env.DB.prepare("SELECT id, status, seconds, error, result, created_at FROM jobs WHERE id = ? AND account_id = ?").bind(m[1], account.id).first();
    if (!job) return json({ error: "not_found" }, 404);
    return json({ job_id: job.id, status: job.status, seconds: job.seconds, error: job.error, transcript: safeParse(job.result) });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const idem = request.headers.get("Idempotency-Key") ?? id();
  const existing = await env.DB.prepare("SELECT id, status, result FROM jobs WHERE account_id = ? AND idempotency_key = ?").bind(account.id, idem).first();
  if (existing) return json({ job_id: existing.id, status: existing.status, transcript: safeParse(existing.result) });
  const form = await request.formData().catch(() => null);
  const file = form?.get("audio") ?? form?.get("file");
  if (!file || typeof file === "string") return json({ error: "audio_required" }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 500 * 1024 * 1024) return json({ error: "file_too_large", max_bytes: 524288000 }, 413);
  const jobId = id();
  await env.DB.prepare("INSERT INTO jobs (id, account_id, idempotency_key, status, provider) VALUES (?, ?, ?, 'running', 'deepgram')").bind(jobId, account.id, idem).run();
  const lang = form?.get("language") ?? "en";
  const dg = await fetch(`https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&timestamps=true&punctuate=true&language=${encodeURIComponent(lang)}`, {
    method: "POST", headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}`, "Content-Type": file.type || "application/octet-stream" }, body: bytes,
  });
  const out = await dg.json().catch(() => null);
  if (!dg.ok || !out?.results) {
    await env.DB.prepare("UPDATE jobs SET status = 'failed', error = ? WHERE id = ?").bind(out?.err_msg ?? "deepgram_failed", jobId).run();
    return json({ error: "transcription_failed", job_id: jobId }, 502);
  }
  const alt = out.results.channels?.[0]?.alternatives?.[0] ?? {};
  const transcript = { text: alt.transcript ?? "", words: alt.words ?? [], language: out.results.channels?.[0]?.detected_language ?? lang };
  await env.DB.prepare("UPDATE jobs SET status = 'complete', seconds = ?, result = ? WHERE id = ?").bind(out.metadata?.duration ?? null, JSON.stringify(transcript), jobId).run();
  return json({ job_id: jobId, status: "complete", seconds: out.metadata?.duration ?? null, transcript });
}

// ----- contact -----
async function handleContact(request, env) {
  // Events go to backend/events.mjs; this handler is the Studio contact form's.
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const ip = request.headers.get("CF-Connecting-IP") ?? "anon";
  if (env.RATE_LIMITER) {
    const { success } = await env.RATE_LIMITER.limit({ key: `contact:${ip}` });
    if (!success) return json({ error: "rate_limited" }, 429);
  }
  // The page posts JSON; a plain HTML form posts form-data. Both carry the same fields.
  const type = request.headers.get("content-type") ?? "";
  let form = null;
  if (type.includes("application/json")) {
    const body = await request.json().catch(() => null);
    form = body && typeof body === "object" ? new Map(Object.entries(body).map(([k, v]) => [k, String(v ?? "")])) : null;
  } else form = await request.formData().catch(() => null);
  const email = String(form?.get("email") ?? "").trim();
  const message = String(form?.get("message") ?? "").trim();
  if (message.length < 5 || message.length > 5000) return json({ error: "message_invalid" }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "email_invalid" }, 400);
  if (!env.DB) return json({ error: "not_connected" }, 503);
  const msgId = "msg_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const payload = JSON.stringify({
    email: email.slice(0, 200) || null,
    subject: String(form?.get("subject") ?? "").slice(0, 200) || null,
    message,
    page: String(form?.get("page") ?? "").slice(0, 200) || null,
  });
  const path = String(form?.get("path") ?? new URL(request.headers.get("Referer") ?? "https://x/").pathname ?? "/contact/").slice(0, 200);
  const batch = [
    env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
      .bind(msgId, path, payload, new Date().toISOString()),
    env.DB.prepare("INSERT OR IGNORE INTO contact_messages (id, email, subject, message, page) VALUES (?, ?, ?, ?, ?)")
      .bind(msgId, email.slice(0, 200) || null, String(form?.get("subject") ?? "").slice(0, 200) || null, message, path),
  ];
  try { await env.DB.batch(batch); }
  catch (err) { await batch[0].run().catch(() => { throw err; }); }
  return json({ ok: true });
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const p = url.pathname;
  if (p.startsWith("/api/auth/")) return handleAuth(request, env, url);
  if (p.startsWith("/api/pay/")) return handlePay(request, env, url);
  if (p.startsWith("/api/transcribe")) return handleTranscribe(request, env, url);
  if (p === "/api/_site/events") return handleEvents(request, env);
  if (p === "/api/_site/results-count") return handleResultsCount(request, env);
  if (p === "/api/_site/contact") return handleContact(request, env);
  return null;
}
