#!/usr/bin/env node
// The site's payment catalog in the owner's Waffo store (owner-accounts.md, "Waffo"):
// one product per tier at the contract's price, tagged with shipsite_project_id and
// shipsite_tier_id, plus the first-month intro coupon. Run once per environment with
// that environment's own key and state that key's environment explicitly (test key +
// WAFFO_ENV=test, live key + WAFFO_ENV=prod) — the environment scopes the data the SDK
// addresses and the idempotency keys, so test and live catalogs never collide — and
// print the PAYMENT_PRICES / PAYMENT_TEST_PRICES JSON for wrangler.toml:
//   WAFFO_STORE_ID=… SHIPSITE_PROJECT_ID=… WAFFO_ENV=test \
//   WAFFO_MERCHANT_ID=… WAFFO_PRIVATE_KEY=… node scripts/waffo-setup.mjs
import { WaffoPancake, BillingPeriod, TaxCategory, CouponDiscountType, CouponDuration } from "@waffo/pancake-ts";

const STORE_ID = process.env.WAFFO_STORE_ID ?? "";
const PROJECT = process.env.SHIPSITE_PROJECT_ID ?? "";
const WAFFO_ENV = process.env.WAFFO_ENV ?? "";
const MERCHANT_ID = process.env.WAFFO_MERCHANT_ID ?? "";
const PRIVATE_KEY = (process.env.WAFFO_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
if (!STORE_ID || !PROJECT || !WAFFO_ENV || !MERCHANT_ID || !PRIVATE_KEY) {
  console.error("needs WAFFO_STORE_ID, SHIPSITE_PROJECT_ID, WAFFO_ENV (test|prod), WAFFO_MERCHANT_ID, WAFFO_PRIVATE_KEY");
  process.exit(1);
}
if (WAFFO_ENV !== "test" && WAFFO_ENV !== "prod") {
  console.error("WAFFO_ENV must be test or prod");
  process.exit(1);
}

// The contract (backend/api.mjs TIERS + INTRO, content/pricing.json): Creator $9/month
// with the first month at $2.49 for new customers, Creator yearly $90, Studio $19/month,
// Studio yearly $190, and the one-time 100-cloud-minutes pack at $4.90.
const PREFIX = "Tiktok Transcript";
const SUBSCRIPTIONS = [
  { tier: "creator", name: `${PREFIX} Creator`, billingPeriod: BillingPeriod.Monthly, amount: "9.00" },
  { tier: "creator-annual", name: `${PREFIX} Creator (yearly)`, billingPeriod: BillingPeriod.Yearly, amount: "90.00" },
  { tier: "studio", name: `${PREFIX} Studio`, billingPeriod: BillingPeriod.Monthly, amount: "19.00" },
  { tier: "studio-annual", name: `${PREFIX} Studio (yearly)`, billingPeriod: BillingPeriod.Yearly, amount: "190.00" },
];
const PACK = { tier: "pack-100", name: `${PREFIX} 100 cloud minutes`, amount: "4.90" };

const client = new WaffoPancake({ merchantId: MERCHANT_ID, privateKey: PRIVATE_KEY, environment: WAFFO_ENV });
const products = {};
for (const s of SUBSCRIPTIONS) {
  try {
    const made = await client.subscriptionProducts.create(
      {
        storeId: STORE_ID,
        name: s.name,
        billingPeriod: s.billingPeriod,
        prices: { USD: { amount: s.amount, taxCategory: TaxCategory.SaaS } },
        metadata: { shipsite_project_id: PROJECT, shipsite_tier_id: s.tier },
      },
      { idempotencyKey: `${PROJECT}-${WAFFO_ENV}-sub-${s.tier}` },
    );
    products[s.tier] = made?.product?.id ?? made?.id ?? null;
    console.error(`subscription ${s.tier}: ${products[s.tier]}`);
  } catch (err) {
    console.error(`subscription ${s.tier} FAILED: ${err?.message ?? err}`);
  }
}
try {
  const pack = await client.onetimeProducts.create(
    {
      storeId: STORE_ID,
      name: PACK.name,
      prices: { USD: { amount: PACK.amount, taxCategory: TaxCategory.SaaS } },
      metadata: { shipsite_project_id: PROJECT, shipsite_tier_id: PACK.tier },
    },
    { idempotencyKey: `${PROJECT}-${WAFFO_ENV}-pack-${PACK.tier}` },
  );
  products[PACK.tier] = pack?.product?.id ?? pack?.id ?? null;
  console.error(`pack ${PACK.tier}: ${products[PACK.tier]}`);
} catch (err) {
  console.error(`pack FAILED: ${err?.message ?? err}`);
}

// The intro coupon: the first billing period at $2.49 (a fixed $6.51 off the $9 month),
// bound to the Creator product, one redemption per customer (the first-time mechanism).
// The code goes in promotionCodes only — a coupon-level `code` plus a promotion code of
// the same string self-collides ("Duplicate promotionCodes") and the create is refused.
// A code already taken in that environment (an earlier run) steps to the next one.
let couponId = null;
const CODES = ["CREATOR-FIRST-MONTH", "TT-FIRST-249", "CREATOR-INTRO-B", "TT-FIRST-MONTH-C"];
for (const code of CODES) {
  try {
    const coupon = await client.coupons.create(
      {
        storeId: STORE_ID,
        name: `${PREFIX} first month $2.49`,
        discount: { type: CouponDiscountType.FixedAmount, amountOff: { USD: "6.51" } },
        duration: CouponDuration.Once,
        productIds: products.creator ? [products.creator] : undefined,
        promotionCodes: [{ code, restrictions: { perCustomerLimit: 1 } }],
      },
      { idempotencyKey: `${PROJECT}-${WAFFO_ENV}-coupon-v3-${code}` },
    );
    couponId = coupon?.coupon?.id ?? coupon?.id ?? null;
    console.error(`coupon ${code}: ${couponId}`);
    break;
  } catch (err) {
    console.error(`coupon ${code} FAILED: ${err?.message ?? err}`);
  }
}

// Publish to production (one-way) so prod checkout sessions find the product versions.
for (const [tier, pid] of Object.entries(products)) {
  if (!pid) continue;
  try {
    if (tier === PACK.tier && client.onetimeProducts?.publish) await client.onetimeProducts.publish({ id: pid });
    else if (client.subscriptionProducts?.publish) await client.subscriptionProducts.publish({ id: pid });
    console.error(`published ${tier}: ${pid}`);
  } catch (err) {
    console.error(`publish ${tier} FAILED: ${err?.message ?? err}`);
  }
}

const out = {
  creator: { product: products.creator, intro_coupon: couponId },
  "creator-annual": { product: products["creator-annual"] },
  studio: { product: products.studio },
  "studio-annual": { product: products["studio-annual"] },
  "pack-100": { product: products["pack-100"] },
};
console.log(JSON.stringify(out, null, 2));
