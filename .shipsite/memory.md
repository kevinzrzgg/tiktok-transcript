# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-12-10 · QA keeps finding: commerce:site-payment-redirect: the site's checkout went to chromewebdata (chrome-error://chromewebdata/), which is not a payment provider's hosted checkout: GET /api/pay/checkout must send the buyer to — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_ca0a8fd9-b05-infra-qa)
- 2026-12-10 · /api/pay/status answered mode "test" on production with a live key bound because the mode regex was /^r?k_live_/, which no Stripe key matches; fixed to /^(sk|rk)_live_/. Live keys, prices, coupon and webhook were already — why: Repeated secret puts changed nothing on 2026-12-10; the defect was in backend/api.mjs, not in the secrets. (from run_a74afc90-f02)
- 2026-12-10 · Live payments on production: PAYMENT_SECRET_KEY (live key), PAYMENT_PROVIDER and PAYMENT_WEBHOOK_SECRET are on the production Worker, 5 live prices and one live webhook exist, yet https://tiktok-transcript.com/api/pay/st — why: Repeated secret puts reported success with no new deployment; status unchanged, so the domain is probably not serving the Worker version carrying the live key, or the live key is not what the Worker reads. Next step: find which script/version tiktok-transcript (from run_581a50d9-7d4)

## Lessons
- 2026-12-11 · Google id_token iss is https://accounts.google.com or accounts.google.com, never the /o/oauth2/v2/auth URL. Pro intro is $1 then $9 via coupon intro_pro_100_v2 (800 cents off once); do not restore the $1.20 coupon. — why: Production callback rejected Google's real issuer and showed "Sign-in is not open yet". Owner set first month to $1, renewal $9. (from run_54391e60-ee2)
- 2026-12-10 · backend/events.mjs handleEvents self-heals a fresh D1 database (creates shipsite_events on rate-limit or insert failure); production's task_start/task_complete gaps were caused by the rate-limit COUNT throwing on a table — why: Shipsite's read of the production record found task_start/task_complete missing while page_view existed; fixed by catching the COUNT separately and creating the table, proven on a local --env production run. (from run_cbfc6289-1ca)
- 2026-12-08 · check_design 报 file-transform 要求未满足时，真实原因是绑定缺 title 且 outputs 只有 text；补上 title 并加 file 输出即过。带文件输入的验收用例必须有真实字节，idle 用例不能带文件。 — why: 本站连续四轮被同一条 finding 挡住，直到改这两处才通过。 (from run_d37764d3-fa2-design)
