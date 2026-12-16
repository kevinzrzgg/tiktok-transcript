# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
- 2026-12-14 · The 2026-12-12 stop of the result-side strong entry-price Pro card (result-offer-card-2026-12-12) is superseded: the owner re-requested it (orq_rnyubwc1u5, 结果后强付费卡). OfferCard with offer={waitOffer}, moment="result" at t — why: Owner's new chat request orq_rnyubwc1u5 asks for the strong paywall card after the result; the earlier stop only covered the 2026-12-12 experiment variant. (from run_75e39176-8e7)
- 2026-12-12 · Do not ship the result-side entry-price strong card experiment result-offer-card-2026-12-12. The owner stopped it on 2026-12-12. (from dijiang:turn_2b350194f88d4817bce7)
- 2026-12-12 · Do not add a strong entry-price Pro checkout card next to the transcript result. — why: Owner asked to stop experiment result-offer-card-2026-12-12. (from dijiang:turn_2b350194f88d4817bce7)

## Product decisions
- 2026-12-16 · Checkout must open the platform-selected integration's hosted checkout: Waffo is primary (selected whenever PAYMENT_PROVIDER is "waffo" or unset and this environment's Waffo merchantId+privateKey are bound); Stripe runs  — why: QA finding commerce:site-payment-redirect (run_9cf9cd3b-0b4): /api/pay/checkout redirected to checkout.stripe.com while the platform's selected payment integration is Waffo; fixed in backend/api.mjs paymentConfig(). (from run_0dbf163c-219)
- 2026-12-15 · Checkout provider: Stripe is PRIMARY whenever the running environment's own Stripe key is bound (PAYMENT_SECRET_KEY on production, PAYMENT_TEST_SECRET_KEY on preview); Waffo is only the fallback when no Stripe key is bou — why: Owner said "要是改不了waffo那就保留stripe" (orq_r9rwlb3z6l); Waffo's hosted checkout repeatedly failed to open for QA (chromewebdata, seen 5×). Fixed in backend/api.mjs paymentConfig + backend/stripe.mjs (intro coupon retry-once-without-coupon at stripe.mjs:202); verif (from run_54c235d1-18a)

## Open issues
- 2026-12-15 · QA keeps finding: commerce:site-payment-redirect: the site's checkout went to chromewebdata (chrome-error://chromewebdata/), which is not a payment provider's hosted checkout: GET /api/pay/checkout must send the buyer to — why: it blocked 6 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 6×] (from run_54c235d1-18a-infra-qa)
- 2026-12-14 · www.tiktok-transcript.com is NXDOMAIN at Cloudflare authoritative NS though the production Worker lists it as a bound origin; only the production deploy may attach apex/www (never add DNS or custom-domain records by hand — why: check_site_setup binds www to production but dig/nslookup on aleena/alex.ns.cloudflare.com return NXDOMAIN; Google crawling any www URL fails. If it still does not resolve after the next production deploy, the owner adds the www DNS record. (from run_84d0277c-e24)
- 2026-12-14 · Post-launch platform re-checks measure the preview Worker; if the preview deployment is older than the version named in the finding, a fixed defect re-appears (button.ss-primary measured 308×28 on a stale preview, though — why: Preview last deployed 2026-12-13 22:10 (pre-a9dbe0e) while ver_99e0e551-1d7 = a9dbe0e (2026-12-14 11:05) carries the fix; production measured 48px at 390px. A passing build check redeploys preview with current code. (from run_e613dfb4-ec1)
- 2026-12-10 · /api/pay/status answered mode "test" on production with a live key bound because the mode regex was /^r?k_live_/, which no Stripe key matches; fixed to /^(sk|rk)_live_/. Live keys, prices, coupon and webhook were already — why: Repeated secret puts changed nothing on 2026-12-10; the defect was in backend/api.mjs, not in the secrets. (from run_a74afc90-f02)
- 2026-12-10 · Live payments on production: PAYMENT_SECRET_KEY (live key), PAYMENT_PROVIDER and PAYMENT_WEBHOOK_SECRET are on the production Worker, 5 live prices and one live webhook exist, yet https://tiktok-transcript.com/api/pay/st — why: Repeated secret puts reported success with no new deployment; status unchanged, so the domain is probably not serving the Worker version carrying the live key, or the live key is not what the Worker reads. Next step: find which script/version tiktok-transcript (from run_581a50d9-7d4)

## Lessons
- 2026-12-13 · components finding 的检查器只在 prose 里认英文短语（"primary button"、"secondary button"、"upload area" 等）：中文组件描述会一直失败；把控件规格用英文术语写进 prose 组件节 + visual_recipe.css + variant_defaults 三处即可通过。 — why: run_918e39b0-02f 与本 run 共 5 次 check_design 因该 finding 失败，改为英文组件节后立即通过。 (from run_85910119-f08)
- 2026-12-13 · finish 前的旁观者式复核（草稿并排参考板与竞品截图、按 PRD 承诺与定稿文案读契约）必须显式执行并 self_review 记录，仅凭 check_design 通过不算完成。 — why: turn 1 finish 两次被拒，原因都是缺少这步复核而非契约检查。 (from run_918e39b0-02f-design)
- 2026-12-13 · check_design 的 components finding 靠视觉样式表与一段以英文名（primary button、secondary button、text input、select、slider）逐控件写状态的「Components」段落才能消掉；中文-only 控件描述不算数。另外 visual_recipe.css 的 url() 只允许站内 /images/ 与 SVG url(#id)，data: URI 会被剥离 — why: 本站设计 run 2 连续两轮被 components finding 挡住，加英文控件清单后立即通过；渲染又测出 1px 边框对比需 ≥3:1、hover 须超过 hairline（2px 金边才合格）。 (from run_918e39b0-02f-design)
- 2026-12-11 · ContactPage must stay a server component that renders section item lists through SectionBody; a client ContactPage drops those lists from the static HTML and fails the frozen-word check (83 of 253). Home freshness is con — why: Post-launch recheck of ver_98af3c1c-a60: strategy show_last_updated had no time/dateModified, and /contact/ rendered 83/253 frozen words because lists were not in the static export. (from run_201b1cd2-710)
- 2026-12-11 · Google id_token iss is https://accounts.google.com or accounts.google.com, never the /o/oauth2/v2/auth URL. Pro intro is $1 then $9 via coupon intro_pro_100_v2 (800 cents off once); do not restore the $1.20 coupon. — why: Production callback rejected Google's real issuer and showed "Sign-in is not open yet". Owner set first month to $1, renewal $9. (from run_54391e60-ee2)
- 2026-12-10 · backend/events.mjs handleEvents self-heals a fresh D1 database (creates shipsite_events on rate-limit or insert failure); production's task_start/task_complete gaps were caused by the rate-limit COUNT throwing on a table — why: Shipsite's read of the production record found task_start/task_complete missing while page_view existed; fixed by catching the COUNT separately and creating the table, proven on a local --env production run. (from run_cbfc6289-1ca)
- 2026-12-08 · check_design 报 file-transform 要求未满足时，真实原因是绑定缺 title 且 outputs 只有 text；补上 title 并加 file 输出即过。带文件输入的验收用例必须有真实字节，idle 用例不能带文件。 — why: 本站连续四轮被同一条 finding 挡住，直到改这两处才通过。 (from run_d37764d3-fa2-design)
