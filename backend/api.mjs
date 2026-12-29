// The site's own API routes, imported by worker.mjs. Every route answers
import { handleEvents, handleResultsCount } from "./events.mjs";
// The server-only production measurement: one trial_task row per logical job.
import { settleTrialTask } from "./trial-task.mjs";
// Stripe — the fallback payment provider, used only when this environment has no
// bound Waffo merchantId+privateKey (Waffo is the platform-selected integration and
// runs whenever its keys are bound).
import { handleStripeCheckout, handleStripeWebhook, handleStripePortal, ensureStripeCatalog, stripeStatus } from "./stripe.mjs";
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";
// honestly when the owner has not connected its service yet.
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
const id = () => crypto.randomUUID();
// A small on-site page for a flow the owner has not connected yet (billing, Google
// sign-in): a browser following a link must never land on bare JSON it cannot read.
const friendlyPage = (request, env, title, message, backHref) => {
  // The back link must point at the host the visitor is actually on, or it strands
  // them on an unreachable host (the "https://x/" placeholder was unreachable).
  const back = new URL(backHref, baseUrl(request, env)).toString();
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
    // Metered units left: the tier's minutes minus what this account's completed
    // cloud jobs used in the last 30 days — the same window the transcription route
    // checks before it charges anything (contract metered_units_per_month).
    let minutesLeft = null;
    if (purchase && TIERS[purchase.plan]?.minutes > 0) {
      const used = await env.DB.prepare(
        "SELECT COALESCE(SUM(seconds), 0) AS used FROM jobs WHERE account_id = ? AND status = 'complete' AND created_at >= datetime('now', '-31 days')"
      ).bind(account.id).first();
      minutesLeft = Math.max(0, TIERS[purchase.plan].minutes - Math.ceil(Number(used?.used ?? 0)));
    }
    return json({ signed_in: true, email: account.email, plan: purchase?.plan ?? "free", period: purchase?.period ?? null, subscription: Boolean(purchase && purchase.period !== "once"), minutes_left: minutesLeft });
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
    // A state and a nonce tie the callback to this browser and to this one
    // request; both come back on the cookie and must match. The redirect does
    // not depend on Accept: any caller that reaches the sign-in route while the
    // Google client is bound is sent to Google's consent screen — an API-style
    // probe must never be told "not configured" when it is.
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
    const next = url.searchParams.get("next") ?? url.searchParams.get("returnTo") ?? "/";
    // A redirect built by hand: Response.redirect() hands back a Response
    // whose headers are immutable, so the cookie could never be set and the
    // route threw on production (2026-12-10).
    return new Response(null, {
      status: 302,
      headers: { Location: redirect.toString(), "Cache-Control": "no-store", "Set-Cookie": `tt_oauth=${state}.${nonce}.${encodeURIComponent(next)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` },
    });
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
  // The readable hint cookie is what makes the page sign-in returns to show the
  // account at once: the header reads /api/auth/me only while it is set.
  const signedInHeaders = new Headers({ Location: dest.toString(), "Cache-Control": "no-store" });
  signedInHeaders.append("Set-Cookie", `${cookieName}=${token}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`);
  signedInHeaders.append("Set-Cookie", "shipsite_session_hint=1; Path=/; Max-Age=2592000; Secure; SameSite=Lax");
  return new Response(null, { status: 302, headers: signedInHeaders });
}

// ----- payments (Waffo Pancake — the owner's payment platform) -----
// The catalog (products, prices, the first-month coupon) lives in the owner's Waffo
// store; wrangler.toml maps each tier to its product id per environment (PAYMENT_PRICES
// live, PAYMENT_TEST_PRICES test). This code opens Waffo's own hosted checkout and
// keeps the store's webhook honest: verify with the SDK's built-in platform key,
// deduplicate on (eventType, eventId), then record the purchase.
export const TIERS = {
  creator: { name: "Creator", amount: 9, period: "month", minutes: 400, max_video_minutes: 180 },
  "creator-annual": { name: "Creator (yearly)", amount: 90, period: "year", minutes: 400, max_video_minutes: 180 },
  studio: { name: "Studio", amount: 19, period: "month", minutes: 1200, max_video_minutes: 180, batch_files: 10 },
  "studio-annual": { name: "Studio (yearly)", amount: 190, period: "year", minutes: 1200, max_video_minutes: 180, batch_files: 10 },
  // One-time pack: no renewal, its minutes never expire.
  "pack-100": { name: "100 cloud minutes", amount: 4.9, period: "once", minutes: 100, max_video_minutes: 180, one_time: true },
};
// Content copy may spell the yearly tiers and the pack with underscores; both open the
// same tier's checkout. The contract's ids above stay the canonical ones.
const TIER_ALIASES = { creator_yearly: "creator-annual", studio_yearly: "studio-annual", pack_100: "pack-100" };
const safeParse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
// The intro offer: a first-time customer's first billing period at $2.49 (contract
// first_period_price). The coupon — one billing period, fixed amount — is locked onto
// the checkout session and passed only to an account that has never paid, so a buyer
// who cancels does not get it again.
const INTRO = { creator: { amount: 2.49, label: "$2.49 for your first month (new customers only), then $9 a month" } };
// The product names the catalog setup (scripts/waffo-setup.mjs) creates; renewals and
// plan changes that arrive without the checkout's metadata are attributed by name.
export const TIER_BY_NAME = {
  "Tiktok Transcript Creator": "creator",
  "Tiktok Transcript Creator (yearly)": "creator-annual",
  "Tiktok Transcript Studio": "studio",
  "Tiktok Transcript Studio (yearly)": "studio-annual",
  "Tiktok Transcript 100 cloud minutes": "pack-100",
};

export function paymentConfig(env) {
  const prod = env.SHIPSITE_ENVIRONMENT === "production";
  const merchantId = prod ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKey = prod ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  const stripeKey = prod ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  return {
    mode: prod ? "live" : "test",
    // Waffo is authoritative: the platform-selected integration runs whenever this
    // environment's own Waffo merchantId and privateKey are bound — the live pair
    // (PAYMENT_MERCHANT_ID / PAYMENT_PRIVATE_KEY) on production, the test pair
    // (PAYMENT_TEST_MERCHANT_ID / PAYMENT_TEST_PRIVATE_KEY) on preview — so the
    // checkout opens Waffo's hosted checkout and /api/pay/status and the contract's
    // provider "waffo" agree. Stripe is only a fallback, and only when a Stripe
    // secret is actually bound in this environment: with no Stripe key, checkout
    // stays on Waffo (answering payment_not_connected until billing is connected)
    // rather than attempting a Stripe session it cannot create — the old
    // Stripe-first assumption was the cause of "Checkout could not start".
    provider: (merchantId && privateKey) || !stripeKey ? "waffo" : "stripe",
    merchantId,
    privateKey,
    storeId: env.WAFFO_STORE_ID ?? null,
    prices: safeParse(prod ? env.PAYMENT_PRICES : env.PAYMENT_TEST_PRICES) ?? {},
    // Stripe side: the live key on production, the test key on preview, each
    // environment's pinned price ids, and the webhook's signing secret.
    stripeKey,
    stripePrices: safeParse(prod ? env.PAYMENT_STRIPE_PRICES : env.PAYMENT_TEST_STRIPE_PRICES) ?? {},
    stripeWebhookSecret: env.PAYMENT_WEBHOOK_SECRET ?? null,
    project: env.SHIPSITE_PROJECT_ID ?? null,
    publicSales: env.PUBLIC_SALES_ALLOWED === "true",
  };
}
// The client is built per request from the environment's own keys (never at module top
// level). Signing sessions carry no environment of their own, so the config states it
// explicitly: the preview Worker signs test-store data, production signs prod data.
export function waffoClient(cfg) {
  return new WaffoPancake({ merchantId: cfg.merchantId, privateKey: cfg.privateKey, environment: cfg.mode === "live" ? "prod" : "test" });
}
function priceEntry(cfg, tier) {
  return cfg.prices[tier] ?? cfg.prices[TIER_ALIASES[tier]] ?? null;
}
function productIdFor(cfg, tier) {
  const entry = priceEntry(cfg, tier);
  return typeof entry === "string" ? entry : entry?.product ?? null;
}
function introCouponFor(cfg, tier) {
  const entry = priceEntry(cfg, tier);
  return typeof entry === "object" && entry ? entry.intro_coupon ?? null : null;
}
async function hasEverPaid(env, accountId) {
  if (!accountId) return false;
  const row = await env.DB.prepare("SELECT id FROM purchases WHERE account_id = ? LIMIT 1").bind(accountId).first();
  return Boolean(row);
}

// Every step of the checkout funnel is measured by the Worker itself: the open, each
// error, a sign-in the flow still needs, the provider accepting the session, and the
// buyer coming back — the client-side funnel only sees the click.
async function recordCheckoutEvent(env, name, path, props) {
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?, ?, ?, ?, ?, NULL, NULL)")
      .bind("co_" + id().replace(/-/g, "").slice(0, 20), name, path, JSON.stringify(props ?? {}).slice(0, 2000), new Date().toISOString()).run();
  } catch (err) { console.error(name + " not stored", err?.message ?? err); }
}

async function handlePay(request, env, url) {
  const p = url.pathname;
  const cfg = paymentConfig(env);
  const wantsHtml = (request.headers.get("Accept") ?? "").includes("text/html");
  if (p === "/api/pay/plan") {
    // The payment catalog: every plan's limits, the free tier's, the offers and the
    // entry offer the wait / limit / result cards render. Amounts come from TIERS and
    // INTRO — the contract — never from copy typed on a page.
    // With Stripe the catalog lives in Stripe itself: resolve every tier's price id
    // once here (cached in D1) so offers only list tiers a checkout can charge.
    const stripePrices = cfg.provider === "stripe"
      ? await ensureStripeCatalog(env, cfg, TIERS).catch(() => ({}))
      : null;
    // The free tier's limits, and the caller's own limits from the same numbers the
    // routes below enforce (TIERS for a purchase, the free tier otherwise) — every
    // visitor, signed out or signed in, gets a real limits object, never null.
    // The free tier runs on the visitor's own device: no cloud minutes at all, and the
    // on-device run stops at the free tier's own caps — 500 MB and 2 hours — the tool enforces.
    const freeLimits = { minutes: 0, max_video_minutes: 120, max_file_mb: 500 };
    const caller = await planFor(request, env);
    const callerTier = TIERS[caller.plan];
    return json({
      plans: Object.entries(TIERS).map(([tier, t]) => ({
        id: tier, tier, name: t.name, amount: t.amount, period: t.period, minutes: t.minutes,
        max_video_minutes: t.max_video_minutes, one_time: Boolean(t.one_time),
        intro: INTRO[tier]?.amount ?? null,
      })),
      // A cookie-free visitor gets only the free plan and the public limits; buyer
      // identity and private grants stay behind the session check (planFor ->
      // currentAccount). Only public catalog fields go out — no account, order,
      // entitlement or mode detail.
      plan: caller.plan,
      paid: caller.plan !== "free",
      signedIn: Boolean(caller.account),
      limits: callerTier
        ? {
            minutes: callerTier.minutes,
            max_video_minutes: callerTier.max_video_minutes,
            ...(callerTier.batch_files ? { batch_files: callerTier.batch_files } : {}),
          }
        : freeLimits,
      planLimits: { free: freeLimits },
      offers: Object.keys(INTRO).filter((tier) => cfg.provider === "stripe" ? Boolean(stripePrices?.[tier]) : Boolean(productIdFor(cfg, tier))).map((tier) => ({
        id: `${tier}-intro`, tier, label: INTRO[tier].label, amount_usd: INTRO[tier].amount, first_time_only: true,
        ...(tier === "creator" ? {
          tier_id: "creator", name: TIERS.creator.name,
          price_usd: TIERS.creator.amount, intro_price_usd: INTRO.creator.amount, period: TIERS.creator.period,
          checkout_path: "/api/pay/checkout?plan=creator", plans_path: "/pricing/",
          button: "Get Creator", terms: `$${INTRO.creator.amount.toFixed(2)} for your first ${TIERS.creator.period}, then $${TIERS.creator.amount}/${TIERS.creator.period} — for new customers only`,
          // The wait card's figures: on-device free run vs the cloud lane, which returns in about a minute.
          free_seconds: 180, paid_seconds: 60,
          free_max_video_minutes: freeLimits.max_video_minutes, paid_max_video_minutes: TIERS.creator.max_video_minutes,
          wait_offer_after_seconds: 20,
        } : {}),
      })),
    });
  }
  if (p === "/api/pay/status") {
    if (cfg.provider === "stripe") return stripeStatus(env, cfg, TIERS, json);
    const bound = Boolean(cfg.merchantId && cfg.privateKey);
    return json({
      keysBound: bound, mode: cfg.mode, provider: "waffo", store: cfg.storeId,
      project: env.SHIPSITE_PROJECT_ID ?? null, public_sales: cfg.publicSales,
      products: Object.fromEntries(Object.entries(TIERS).map(([tier]) => [tier, productIdFor(cfg, tier)]).filter(([, v]) => Boolean(v))),
    });
  }
  if (p === "/api/pay/webhook") {
    // The provider's signature check runs before anything else, so a wrong signature
    // is a 400 refusal the provider does not retry — never a throw (a thrown handler
    // surfaces as 500 handler_error and looks like an outage).
    const webhookCtx = { TIERS, json, recordCheckoutEvent };
    try {
      return cfg.provider === "stripe"
        ? await handleStripeWebhook(request, env, cfg, webhookCtx)
        : await handleWaffoWebhook(request, env, cfg);
    } catch (err) {
      console.error("webhook handler failed", err?.message ?? err);
      return json({ error: "webhook_failed" }, 500);
    }
  }
  if (p === "/api/pay/checkout") {
    // A browser coming from a pricing CTA lands on Waffo's own hosted checkout page
    // (303 to session.checkoutUrl) or, when billing is not connected yet, on a small
    // friendly page — never a bare JSON error the browser cannot show.
    const rawTier = url.searchParams.get("plan") ?? "";
    const tier = TIERS[rawTier] ? rawTier : TIER_ALIASES[rawTier] ?? null;
    const account = await currentAccount(request, env);
    // The open of the checkout step itself is measured (owner request): which plan was
    // asked for, in which mode, and whether the visitor is signed in.
    await recordCheckoutEvent(env, "checkout_opened", url.pathname, { plan: rawTier || null, mode: cfg.mode, signed_in: Boolean(account) });
    if (!cfg.publicSales) {
      await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "sales_paused", plan: rawTier || null, mode: cfg.mode });
      if (wantsHtml) return friendlyPage(request, env, "Sales are paused", "Paid plans are not open right now. The free tool still works without an account.", "/pricing/");
      return json({ error: "sales_paused" }, 402);
    }
    if (!tier) {
      await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "plan_not_for_sale", plan: rawTier || null, mode: cfg.mode, provider: cfg.provider });
      if (wantsHtml) return friendlyPage(request, env, "Plan not found", "That plan is not on the menu. Pick a plan on the pricing page.", "/pricing/");
      return json({ error: "plan_not_for_sale", plan: rawTier }, 402);
    }
    // Stripe (the fallback provider) runs its own hosted checkout: 303 to the
    // session's hosted page, or the friendly page when billing is not connected.
    if (cfg.provider === "stripe") {
      return handleStripeCheckout(request, env, url, {
        cfg, wantsHtml, tier, account,
        firstTime: Boolean(INTRO[tier]) && !(account ? await hasEverPaid(env, account.id) : false),
        TIERS, INTRO, json, friendlyPage, baseUrl, recordCheckoutEvent,
      });
    }
    if (!cfg.merchantId || !cfg.privateKey || !cfg.storeId) {
      await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "payment_not_connected", plan: tier, mode: cfg.mode, provider: cfg.provider });
      if (wantsHtml) return friendlyPage(request, env, "Checkout is not open yet", "Billing is being connected. The free tool still works without an account.", "/pricing/");
      return json({ error: "payment_not_connected" }, 503);
    }
    // Buy goes straight to the hosted checkout (owner request: 点购买直接进付款页):
    // the provider takes the buyer's email itself, so a guest purchase is kept by that
    // email and joins the account at the next sign-in. Sign-in is not put in front of
    // payment; where an account is genuinely needed (plan management) it still is.
    const product = productIdFor(cfg, tier);
    if (!product) return json({ error: "price_missing", plan: tier }, 503);
    const firstTime = Boolean(INTRO[tier]) && !(account ? await hasEverPaid(env, account.id) : false);
    let couponId = firstTime ? introCouponFor(cfg, tier) : null;
    const metadata = {
      shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "",
      shipsite_tier_id: tier,
      shipsite_period: TIERS[tier].period,
      shipsite_account_id: account?.id ?? "",
      shipsite_offer: firstTime ? INTRO[tier].label : "",
    };
    const successUrl = `${baseUrl(request, env)}/api/pay/return?plan=${encodeURIComponent(tier)}`;
    const client = waffoClient(cfg);
    let session;
    // storeId belongs on every session, guest or signed-in: without it the provider
    // cannot tell which store the checkout belongs to and rejects the create call.
    const sessionParams = (withCoupon) => ({
      storeId: cfg.storeId, productId: product, currency: "USD", successUrl, metadata,
      ...(withCoupon && couponId ? { couponId } : {}),
      ...(account
        ? { buyerIdentity: account.id, buyerEmail: account.email, lockBuyerEmail: true }
        : {}),
    });
    try {
      session = account
        ? await client.checkout.authenticated.create(sessionParams(true))
        : await client.checkout.anonymous.create(sessionParams(true));
    } catch (err) {
      // The intro coupon must never block checkout: if the provider rejects the
      // session while the entry offer's coupon was attached (a missing, expired or
      // invalid coupon at the provider), retry once without it before giving up.
      if (couponId) {
        try {
          session = account
            ? await client.checkout.authenticated.create(sessionParams(false))
            : await client.checkout.anonymous.create(sessionParams(false));
          couponId = null;
        } catch (retryErr) {
          console.error("checkout session failed (retry without coupon too)", retryErr?.message ?? retryErr);
          await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "session_create_failed", plan: tier, mode: cfg.mode, provider: cfg.provider, coupon_removed: true, detail: String(retryErr?.message ?? retryErr).slice(0, 300) });
          if (wantsHtml) return friendlyPage(request, env, "Checkout could not start", "The payment provider did not open a checkout page. Try again in a moment.", "/pricing/");
          return json({ error: "checkout_failed", detail: retryErr?.message ?? null }, 502);
        }
      } else {
        console.error("checkout session failed", err?.message ?? err);
        await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "session_create_failed", plan: tier, mode: cfg.mode, provider: cfg.provider, detail: String(err?.message ?? err).slice(0, 300) });
        if (wantsHtml) return friendlyPage(request, env, "Checkout could not start", "The payment provider did not open a checkout page. Try again in a moment.", "/pricing/");
        return json({ error: "checkout_failed", detail: err?.message ?? null }, 502);
      }
    }
    const checkoutUrl = session?.checkoutUrl ?? session?.url ?? null;
    if (!checkoutUrl) {
      await recordCheckoutEvent(env, "checkout_error", url.pathname, { reason: "no_checkout_url", plan: tier, mode: cfg.mode, provider: cfg.provider, detail: String(session?.error?.message ?? "").slice(0, 300) });
      if (wantsHtml) return friendlyPage(request, env, "Checkout could not start", "The payment provider did not open a checkout page. Try again in a moment.", "/pricing/");
      return json({ error: "checkout_failed", detail: session?.error?.message ?? null }, 502);
    }
    // checkout_started is recorded by the Worker only, after the provider accepted the
    // session (the funnel's tags live in the event's props).
    try {
      await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?, 'checkout_started', ?, ?, ?, NULL, NULL)")
        .bind("co_" + id().replace(/-/g, "").slice(0, 20), url.pathname, JSON.stringify({ tier, offer: couponId ? "creator-intro" : null, mode: cfg.mode, provider: cfg.provider }).slice(0, 2000), new Date().toISOString()).run();
    } catch (err) { console.error("checkout_started not stored", err?.message ?? err); }
    // Recovery: a readable cookie remembers which plan's checkout this browser
    // opened, so a returning visitor can be asked once, with consent, to continue.
    return new Response(null, {
      status: 303,
      headers: {
        Location: checkoutUrl,
        "Cache-Control": "no-store",
        "Set-Cookie": `tt_left_plan=${tier}; Path=/; Max-Age=2592000; Secure; SameSite=Lax`,
      },
    });
  }
  if (p === "/api/pay/return") {
    // The buyer is back from the hosted checkout: mark the order on the pricing page,
    // which shows the paid state once the webhook has recorded the purchase.
    const plan = url.searchParams.get("plan") ?? "";
    const headers = { Location: new URL("/pricing/?paid=1", baseUrl(request, env)).toString(), "Cache-Control": "no-store" };
    // The abandoned-checkout cookie has done its job once the buyer is back; the
    // recovery ask is not repeated for a plan that was just paid for.
    headers["Set-Cookie"] = `tt_order=${encodeURIComponent(plan)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`;
    headers.append ? null : null;
    const out = new Headers(headers);
    out.append("Set-Cookie", "tt_left_plan=; Path=/; Max-Age=0; Secure; SameSite=Lax");
    return new Response(null, { status: 302, headers: out });
  }
  if (p === "/api/pay/left-plan") {
    // Checkout recovery (owner, conversion check step 8): the page asks which plan's
    // checkout this browser opened without paying, so a returning visitor sees the
    // offer they left — once, with consent. The cookie is read and cleared here so
    // the client never touches document.cookie. GET answers the plan; POST clears
    // it when the visitor declines the ask.
    const raw = (request.headers.get("Cookie") ?? "")
      .split(/;\s*/)
      .find((piece) => piece.startsWith("tt_left_plan="));
    let tier = "";
    if (raw) { try { tier = decodeURIComponent(raw.slice("tt_left_plan=".length)).trim(); } catch { tier = ""; } }
    if (request.method === "POST") {
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store", "Set-Cookie": "tt_left_plan=; Path=/; Max-Age=0; Secure; SameSite=Lax" },
      });
    }
    const out = json({ plan: TIERS[tier] ? tier : null });
    out.headers.set("Cache-Control", "no-store");
    return out;
  }
  if (p === "/api/pay/portal") {
    const account = await currentAccount(request, env);
    if (!account && googleReady(env)) {
      // A gated flow that asks for sign-in is measured too (conversion step 7).
      await recordCheckoutEvent(env, "signin_required", url.pathname, { flow: "portal", mode: cfg.mode });
      if (wantsHtml) return new Response(null, { status: 302, headers: { Location: new URL(`/api/auth/google/start?next=${encodeURIComponent("/api/pay/portal")}`, baseUrl(request, env)).toString(), "Cache-Control": "no-store" } });
      return json({ error: "sign_in_required" }, 401);
    }
    if (!account) {
      if (wantsHtml) return friendlyPage(request, env, "Manage your plan", "Plan management opens with an account. You can still write to us and we will help.", "/contact/");
      return json({ error: "sign_in_required" }, 401);
    }
    const owned = account
      ? Boolean(await env.DB.prepare("SELECT id FROM purchases WHERE (account_id = ? OR email = ?) AND status != 'incomplete' LIMIT 1").bind(account.id, account.email).first().catch(() => null))
      : false;
    if (!owned) {
      if (wantsHtml) return new Response(null, { status: 302, headers: { Location: new URL("/pricing/?no_subscription=1", baseUrl(request, env)).toString(), "Cache-Control": "no-store" } });
      return json({ error: "no_subscription" }, 404);
    }
    if (!cfg.merchantId || !cfg.privateKey || !cfg.storeId) return json({ error: "payment_not_connected" }, 503);
    // Waffo's hosted customer portal opens on the buyer identity the checkout was
    // created with (the account id): payment method, plan change, cancel.
    const client = waffoClient(cfg);
    const { portalUrl } = await client.auth.createCustomerPortalLink({ storeId: cfg.storeId, buyerIdentity: account.id });
    if (!portalUrl) return json({ error: "portal_failed" }, 502);
    return wantsHtml ? new Response(null, { status: 302, headers: { Location: portalUrl, "Cache-Control": "no-store" } }) : json({ url: portalUrl, provider: "waffo" });
  }
  return json({ error: "not_found" }, 404);
}

// The store's webhook: every event is verified with Waffo's own platform key (built
// into the SDK — no secret stored here), checked against the endpoint's mode and
// store, deduplicated on (eventType, eventId), and only then acted on. A paid plan is
// granted by recording the purchase; a cancellation or refund ends it. Return 2xx for
// anything verified; 5xx only on storage failure so Waffo delivers again.
async function handleWaffoWebhook(request, env, cfg) {
  if (!cfg.merchantId || !cfg.privateKey) return json({ error: "payment_not_connected" }, 503);
  if (!env.DB) return json({ error: "storage_unavailable" }, 500);
  const raw = await request.text();
  const signature = request.headers.get("X-Waffo-Signature") ?? "";
  const expected = cfg.mode === "live" ? "prod" : "test";
  let event;
  try {
    event = await verifyWebhook(raw, signature, { environment: expected });
  } catch (err) {
    console.error("webhook signature failed", err?.message ?? err);
    return json({ error: "bad_signature" }, 400);
  }
  if (event?.mode && event.mode !== expected) return json({ error: "mode_mismatch" }, 400);
  if (cfg.storeId && event?.storeId && event.storeId !== cfg.storeId) return json({ error: "store_mismatch" }, 400);
  const eventType = String(event?.eventType ?? event?.type ?? "");
  const eventId = String(event?.eventId ?? event?.id ?? "");
  if (!eventType || !eventId) return json({ received: true });
  let fresh = true;
  try {
    const r = await env.DB.prepare("INSERT OR IGNORE INTO shipsite_webhook_events (mode, event_type, event_id) VALUES (?, ?, ?)").bind(expected, eventType, eventId).run();
    fresh = (r.meta?.changes ?? 0) > 0;
  } catch (err) {
    // A database without the table yet (migrations not applied): create it, then retry.
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_webhook_events (mode TEXT NOT NULL, event_type TEXT NOT NULL, event_id TEXT NOT NULL, received_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (event_type, event_id, mode))").run();
    const r = await env.DB.prepare("INSERT OR IGNORE INTO shipsite_webhook_events (mode, event_type, event_id) VALUES (?, ?, ?)").bind(expected, eventType, eventId).run();
    fresh = (r.meta?.changes ?? 0) > 0;
  }
  if (!fresh) return json({ received: true, duplicate: true });
  const data = event?.data ?? {};
  const meta = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const email = typeof data.buyerEmail === "string" ? data.buyerEmail : null;
  const orderId = typeof data.orderId === "string" ? data.orderId : null;
  const amount = data.currency === "USD" && Number.isFinite(Number(data.amount)) ? Number(data.amount) : null;
  // The tier is named by the checkout's metadata; a renewal or plan change that arrives
  // without it is attributed by the product name, which the catalog keeps stable.
  const tier = TIERS[meta.shipsite_tier_id] ? meta.shipsite_tier_id : TIER_BY_NAME[data.productName ?? ""] ?? null;
  // Revenue rows are deduplicated on the payment itself (one row per order + tier),
  // because Waffo may signal one payment with more than one event type.
  const recordRevenue = (name) => {
    const revId = "we_" + String(orderId ?? eventId).replace(/[^a-zA-Z0-9]/g, "").slice(0, 40) + "_" + (tier ?? "x") + "_" + name;
    try {
      env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid, visitor) VALUES (?, ?, '/api/pay/webhook', ?, ?, NULL, NULL)")
        .bind(revId, name, JSON.stringify({ tier, amount_usd: amount, provider: "waffo", mode: expected, order_id: orderId }).slice(0, 2000), new Date().toISOString()).run();
    } catch (err) { console.error("revenue event not stored", err?.message ?? err); }
  };
  if (eventType === "subscription.activated" || eventType === "order.completed") {
    if (!tier) return json({ received: true, unattributed: true });
    const t = TIERS[tier];
    await env.DB.prepare(
      `INSERT INTO purchases (id, account_id, email, plan, period, status, amount_usd, provider, provider_subscription, offer, started_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, 'waffo', ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET status = 'active', plan = excluded.plan, email = COALESCE(excluded.email, purchases.email)`
    ).bind(orderId ?? eventId, meta.shipsite_account_id || null, email, tier, t.period, amount, orderId ?? eventId, meta.shipsite_offer || null).run();
    recordRevenue("purchase");
    return json({ received: true, plan: tier });
  }
  if (["subscription.renewed", "subscription.recovered", "subscription.uncanceled", "subscription.payment_succeeded"].includes(eventType)) {
    // A renewal keeps the entitlement: the subscription row goes back to active. The
    // checkout's metadata does not ride renewals, so the buyer's email is the fallback key.
    let r = await env.DB.prepare("UPDATE purchases SET status = 'active', amount_usd = COALESCE(?, amount_usd) WHERE provider_subscription = ? AND status != 'refunded'").bind(amount, orderId ?? eventId).run();
    if (!(r.meta?.changes) && email) r = await env.DB.prepare("UPDATE purchases SET status = 'active' WHERE email = ? AND status != 'refunded' AND period != 'once'").bind(email).run();
    return json({ received: true, updated: r.meta?.changes ?? 0 });
  }
  if (eventType === "subscription.plan_changed") {
    if (!tier) return json({ received: true, unattributed: true });
    let r = await env.DB.prepare("UPDATE purchases SET plan = ? WHERE provider_subscription = ? AND status = 'active'").bind(tier, orderId ?? eventId).run();
    if (!(r.meta?.changes) && email) r = await env.DB.prepare("UPDATE purchases SET plan = ? WHERE email = ? AND status = 'active' AND period != 'once'").bind(tier, email).run();
    return json({ received: true, plan: tier, updated: r.meta?.changes ?? 0 });
  }
  if (eventType === "subscription.canceling") {
    // Canceling keeps the plan active through the period already paid for; the
    // canceled event (or its absence at renewal time) is what ends it.
    return json({ received: true });
  }
  if (eventType === "subscription.canceled" || eventType === "subscription.past_due") {
    const status = eventType === "subscription.canceled" ? "canceled" : "past_due";
    let r = await env.DB.prepare("UPDATE purchases SET status = ? WHERE provider_subscription = ?").bind(status, orderId ?? eventId).run();
    if (!(r.meta?.changes) && email) r = await env.DB.prepare("UPDATE purchases SET status = ? WHERE email = ? AND status = 'active' AND period != 'once'").bind(status, email).run();
    return json({ received: true, status });
  }
  if (eventType === "refund.succeeded") {
    await env.DB.prepare("UPDATE purchases SET status = 'refunded' WHERE provider_subscription = ? OR id = ?").bind(orderId ?? eventId, orderId ?? eventId).run();
    recordRevenue("refund");
    return json({ received: true });
  }
  return json({ received: true, ignored: eventType });
}
// ----- transcription (Deepgram nova-3, the cloud lane) -----
// The backend contract: the Worker forwards the audio in memory to api.deepgram.com and
// keeps only the transcript — no audio is ever written to storage. Metering is
// server-side: subscription minutes run over a rolling 31-day window, a minute pack's
// grant never expires; anonymous and free sessions reach no cloud endpoint at all.
const DEEPGRAM_MAX_BYTES = 25 * 1024 * 1024; // the extracted-audio cap the client-side hint matches
const BURST_PER_MINUTE = 6;

function minutesUsed(seconds) { return Math.ceil(Number(seconds ?? 0) / 60); }
function fmtStamp(s) {
  const n = Number(s);
  if (!Number.isFinite(n)) return "00:00";
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(Math.round(n % 60)).padStart(2, "0")}`;
}

async function cloudAllowance(env, account) {
  const rows = await env.DB.prepare(
    "SELECT plan, period FROM purchases WHERE (account_id = ? OR email = ?) AND status = 'active'"
  ).bind(account.id, account.email).all();
  let subSeconds = 0, packSeconds = 0;
  for (const p of rows.results ?? []) {
    const t = TIERS[p.plan];
    if (!t) continue;
    if (p.period === "once") packSeconds += (t.minutes ?? 0) * 60;
    else subSeconds += (t.minutes ?? 0) * 60;
  }
  if (subSeconds + packSeconds === 0) return { grant: 0, remaining: 0, usedRolling: 0 };
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(CASE WHEN created_at >= datetime('now', '-31 days') THEN seconds ELSE 0 END), 0) AS used_rolling, COALESCE(SUM(seconds), 0) AS used_all FROM jobs WHERE account_id = ? AND status = 'complete'"
  ).bind(account.id).first();
  const usedRolling = Number(row?.used_rolling ?? 0);
  const usedAll = Number(row?.used_all ?? 0);
  const subRemaining = Math.max(0, subSeconds - usedRolling);
  const packRemaining = Math.max(0, packSeconds - Math.max(0, usedAll - usedRolling));
  return { grant: subSeconds + packSeconds, remaining: subRemaining + packRemaining, usedRolling };
}

// Exported for the settlement tests (scripts run it directly); production reaches it through handleApi.
export async function handleTranscribe(request, env, url) {
  if (!env.DEEPGRAM_API_KEY) return json({ error: "deepgram_not_connected", message: "Cloud transcription is not connected yet." }, 503);
  const account = await currentAccount(request, env);
  if (!account) return json({ error: "sign_in_required" }, 401);
  // The measurement excludes the owner's probes, QA visits and tests: such a request is never a job.
  const measured = !request.headers.has("x-shipsite-probe") && !request.headers.has("x-shipsite-qa-visit");
  const m = url.pathname.match(/^\/api\/transcribe\/([^/]+)$/);
  if (request.method === "GET" && m) {
    const job = await env.DB.prepare("SELECT id, status, seconds, error, result, created_at FROM jobs WHERE id = ? AND account_id = ?").bind(m[1], account.id).first();
    if (!job) return json({ error: "not_found" }, 404);
    return json({ job_id: job.id, status: job.status, seconds: job.seconds, error: job.error, transcript: safeParse(job.result) });
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  // Paid only: the allowance decides, so a free-tier session never consumes anything.
  const allowance = await cloudAllowance(env, account);
  if (allowance.grant === 0 || allowance.remaining <= 0) {
    // Settlement: the entitlement decided this job, no provider call was made (cost is exactly zero).
    // The stable job id keeps an Idempotency-Key replay on the same shipsite_events row (INSERT OR IGNORE);
    // access comes from the entitlement the Worker just enforced — grant > 0 (subscription or pack) is paid.
    if (measured) {
      const idemHeader = request.headers.get("Idempotency-Key");
      const stableJobId = idemHeader ? `${account.id}:${idemHeader}` : `q_${id()}`;
      await settleTrialTask(env, {
        projectId: env.SHIPSITE_PROJECT_ID,
        stableJobId,
        accountId: allowance.grant === 0 ? account.id : null,
        access: allowance.grant > 0 ? "paid" : "free",
        outcome: "error",
        reason: "quota_exceeded",
        costMicros: 0,
        hitReachedFreeLimit: allowance.grant === 0,
      });
    }
    return json({ error: "quota_exceeded", upgrade: "/pricing/", minutes_remaining: 0 }, 402);
  }
  // Burst limit: at most 6 cloud jobs per account per rolling minute.
  const burstRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE account_id = ? AND created_at >= datetime('now', '-60 seconds')").bind(account.id).first();
  if (Number(burstRow?.n ?? 0) >= BURST_PER_MINUTE) return json({ error: "rate_limited", retry_after_seconds: 60 }, 429);
  const idem = request.headers.get("Idempotency-Key") ?? id();
  const existing = await env.DB.prepare("SELECT id, status, result FROM jobs WHERE account_id = ? AND idempotency_key = ?").bind(account.id, idem).first();
  if (existing) return json({ job_id: existing.id, status: existing.status, transcript: safeParse(existing.result) });
  const form = await request.formData().catch(() => null);
  const file = form?.get("audio") ?? form?.get("file");
  if (!file || typeof file === "string") return json({ error: "audio_required" }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > DEEPGRAM_MAX_BYTES) {
    return json({ error: "file_too_large", max_bytes: DEEPGRAM_MAX_BYTES, hint: "Send the extracted audio (mono, 32 kbps) for videos up to 60 minutes." }, 413);
  }
  const ct = String(file.type ?? "");
  if (ct && !/^(audio|video)\//.test(ct)) return json({ error: "unsupported_media_type" }, 415);
  const jobId = id();
  await env.DB.prepare("INSERT INTO jobs (id, account_id, idempotency_key, status, provider) VALUES (?, ?, ?, 'running', 'nova-3')").bind(jobId, account.id, idem).run();
  const lang = String(form?.get("language") ?? "").trim();
  const dgUrl = new URL("https://api.deepgram.com/v1/listen");
  dgUrl.searchParams.set("model", "nova-3");
  dgUrl.searchParams.set("smart_format", "true");
  dgUrl.searchParams.set("utterances", "true");
  if (lang && lang !== "auto") dgUrl.searchParams.set("language", lang);
  const res = await fetch(dgUrl.toString(), {
    method: "POST",
    headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}`, "Content-Type": ct || "application/octet-stream" },
    body: bytes,
  });
  const out = await res.json().catch(() => null);
  const alt = out?.results?.channels?.[0]?.alternatives?.[0];
  if (!res.ok || !alt) {
    const errCode = out?.err_msg ?? `deepgram_failed_${res.status}`;
    await env.DB.prepare("UPDATE jobs SET status = 'failed', error = ? WHERE id = ?").bind(errCode, jobId).run();
    // Settlement: the job ran but delivered nothing usable. What a failed provider call actually
    // billed is unknown, so cost_micros stays null (never invented); the entitlement reserved was
    // paid (grant > 0 was enforced above, packs included).
    if (measured) {
      await settleTrialTask(env, {
        projectId: env.SHIPSITE_PROJECT_ID,
        stableJobId: jobId,
        access: "paid",
        outcome: "error",
        reason: String(errCode).slice(0, 200),
        costMicros: null,
      });
    }
    return json({ error: "transcription_failed", job_id: jobId }, 502);
  }
  const duration = Number(out.metadata?.duration ?? 0);
  const transcript = {
    text: alt.transcript ?? "",
    language: out.results?.channels?.[0]?.detected_language ?? lang ?? "",
    segments: (out.results?.utterances ?? []).map((u) => ({ start: fmtStamp(u.start), end: fmtStamp(u.end), text: u.transcript ?? "" })),
  };
  await env.DB.prepare("UPDATE jobs SET status = 'complete', seconds = ?, result = ? WHERE id = ?").bind(duration || null, JSON.stringify(transcript), jobId).run();
  // Settlement: usable delivery. cost_micros is the actual provider cost in USD millionths:
  // Deepgram nova-3 bills $0.0043 per audio minute ≈ 71.7 micros a second, taken from the duration
  // the provider returned. The provider call is made once (no retry loop), so the total is one call.
  const costMicros = duration > 0 ? Math.round(duration * 71.6667) : null;
  if (measured) {
    await settleTrialTask(env, {
      projectId: env.SHIPSITE_PROJECT_ID,
      stableJobId: jobId,
      access: "paid",
      outcome: "ok",
      reason: null,
      costMicros,
      seconds: duration > 0 ? duration : null,
    });
    // Fulfilment: the first cloud job an account runs after paying. When the account's latest
    // active purchase started after every completed job before this one, this job is that
    // payment's first use — recorded once per purchase as a fulfilment event, carrying the
    // same costMicros the settlement just used, so gross margin per fulfilment is computed,
    // never invented. All guards stay in try/catch: measurement can never break transcription.
    try {
      const purchase = await env.DB.prepare(
        "SELECT plan, started_at FROM purchases WHERE (account_id = ? OR email = ?) AND status = 'active' ORDER BY started_at DESC LIMIT 1"
      ).bind(account.id, account.email).first();
      if (purchase) {
        const prev = await env.DB.prepare(
          "SELECT MAX(created_at) AS last_use FROM jobs WHERE account_id = ? AND status = 'complete' AND id != ?"
        ).bind(account.id, jobId).first();
        const lastUse = prev?.last_use ?? null;
        if (!lastUse || String(purchase.started_at) > String(lastUse)) {
          await recordCheckoutEvent(env, "paid_first_use", "/api/transcribe", {
            plan: purchase.plan,
            tier: purchase.plan,
            cost_micros: costMicros,
            account: account.id,
          });
        }
      }
    } catch (err) { console.error("paid_first_use not stored", err?.message ?? err); }
  }
  const refreshed = await cloudAllowance(env, account);
  return json({
    job_id: jobId, status: "complete", seconds: duration || null,
    transcript, saved: true,
    minutes_used: minutesUsed(duration),
    minutes_remaining: Math.floor(refreshed.remaining / 60),
  });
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
  // The message row is the record the owner's inbox is read from: name, email and message.
  const name = String(form?.get("name") ?? "").trim().slice(0, 200);
  const payload = JSON.stringify({
    name: name || null,
    email: email.slice(0, 200) || null,
    subject: String(form?.get("subject") ?? "").slice(0, 200) || null,
    message,
    page: String(form?.get("page") ?? "").slice(0, 200) || null,
  });
  const path = String(form?.get("path") ?? new URL(request.headers.get("Referer") ?? "https://x/").pathname ?? "/contact/").slice(0, 200);
  const batch = [
    // Self-healing: an environment whose DB has not run migration 0002 still gets the table.
    env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL)"),
    env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
      .bind(msgId, path, payload, new Date().toISOString()),
    env.DB.prepare("INSERT OR IGNORE INTO contact_messages (id, email, subject, message, page) VALUES (?, ?, ?, ?, ?)")
      .bind(msgId, email.slice(0, 200) || null, String(form?.get("subject") ?? "").slice(0, 200) || null, message, path),
  ];
  // The message row is committed on its own first: the legacy contact_messages copy must never
  // take it down with it when that table is missing or differs on an environment.
  await batch[0].run();
  await batch[1].run().catch(() => {});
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
