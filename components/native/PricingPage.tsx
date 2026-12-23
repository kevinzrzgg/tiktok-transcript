import content from "@/content/pricing.json";
import { siteConfig as config } from "@/lib/site-config";
import { Prose } from "@/components/site/Prose";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { uiStringsFor } from "@/lib/ui-strings";
import { OfferNote } from "@/components/OfferNote";
import { SiteChrome } from "@/components/site/SiteChrome";
import PlanSizes, { type PlanSizeRow } from "@/components/native/PlanSizes";
import { PaywallShown } from "@/components/native/PaywallShown";
import RecoveryOffer from "@/components/native/RecoveryOffer";

const ui = uiStringsFor("en");
const fill = (t: string, values: Record<string, string>) =>
  t.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

// Tier cards from the plans section: Free beside Pro, Studio and the pack;
// each paid column lists its sizes as rows and keeps one buy button.
export default function PricingPage() {
  const plans = content.sections.find((s) => s.id === "plans");
  const tiers = plans?.items ?? [];
  const free = tiers.filter((t) => /free/i.test(t.title));
  const rest = content.sections.filter((s) => s.id !== "plans" && s.id !== "faq");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const sellable = config.publicSalesAllowed !== false;
  const minutes = (n: number) => fill(ui.planMinutesMonth, { minutes: String(n) });
  const perMinute = (price: string) => fill(ui.planPerMinute, { price });

  // Column data: each row's note is the frozen plan copy it describes; the
  // prices here are the ones checkout charges (the $2.49 first month is the
  // contract's creator-intro offer for new customers).
  const columns: { title: string; buy: string; popular?: boolean; variant?: "period"; rows: PlanSizeRow[] }[] = [
    {
      title: "Creator",
      buy: `${ui.planChoose} Creator`,
      popular: true,
      variant: "period",
      rows: [
        {
          tier: "creator",
          benefit: "No more waiting on your own device — long videos go to the cloud and the transcript comes back in minutes.",
          label: ui.planMonthly,
          minutes: minutes(400),
          price: "$2.49 first month, then $9 a month",
          perMinute: perMinute("2.25¢"),
          note: "For new customers only. Cancel anytime.",
          intro: { amount: "$2.49", badge: "First month", then: "then", regular: "$9" },
        },
        {
          tier: "creator-annual",
          benefit: "The same cloud speed as monthly Creator, with one checkout a year instead of a monthly bill.",
          label: "Annual",
          minutes: minutes(400),
          price: "$7.50 a month, billed $90 a year",
          perMinute: perMinute("1.88¢"),
          save: "Save ~11% year one",
          note: "Year one on monthly costs $2.49 + 11 × $9 = $101.49; annual is $90.",
          ctaPrice: "$90 a year",
        },
      ],
    },
    {
      title: "Studio",
      buy: `${ui.planChoose} Studio`,
      variant: "period",
      rows: [
        {
          tier: "studio",
          benefit: "For the weeks when everything uploads at once — three times the Creator allowance, so the minute counter never slows you down.",
          label: ui.planMonthly,
          minutes: minutes(1200),
          price: "$19 a month",
          perMinute: perMinute("1.58¢"),
          spec: "1.58¢/audio minute — 1200 minutes covers about 120 ten-minute videos a month",
          note: "Studio yearly brings the per-minute rate down further still.",
        },
        {
          tier: "studio-annual",
          benefit: "All of Studio's headroom with one checkout a year — no monthly bill to think about.",
          label: "Annual",
          minutes: minutes(1200),
          price: "$15.83 a month, billed $190 a year",
          perMinute: perMinute("1.32¢"),
          save: "Save ~17% vs the $19 monthly",
          ctaPrice: "$190 a year",
        },
      ],
    },
    {
      title: "100 Cloud Minutes",
      buy: ui.planChoosePack,
      rows: [
        {
          tier: "pack-100",
          benefit: "Buy the minutes once and use them whenever you need — they never expire, so there is no subscription.",
          label: ui.planOnce,
          minutes: fill(ui.planMinutesOnce, { minutes: "100" }),
          price: "$4.90 once",
          perMinute: perMinute("4.9¢"),
          note: "A pack for a one-off project.",
        },
      ],
    },
  ];

  return (
    <SiteChrome config={config} path="/pricing/">
    <div className="page pricing-page">
      <PageIntro content={content} />
      <section className="plans-block" id={plans?.id} aria-labelledby="plans-h">
        <h2 id="plans-h">{plans?.title ?? "Plans"}</h2>
        {plans?.body ? <p className="plans-lede"><Prose text={plans.body} /></p> : null}
        {!sellable ? <p className="plans-paused">{ui.pricingPaused}</p> : null}
        {sellable ? <RecoveryOffer /> : null}
        <div className="plan-grid plan-grid-paid">
          {free.map((t) => (
            <article className="plan-card" key={t.title} data-plan={t.title}>
              <h3>{t.title}</h3>
              <p>
                <Prose text={t.body} />
              </p>
              <a className="plan-cta" href="/">{ui.planFree}</a>
            </article>
          ))}
          {sellable
            ? columns.map((c) => (
                <article className={"plan-card" + (c.popular ? " plan-card-popular" : "")} key={c.title} data-plan={c.title} data-shipsite-paywall="" data-shipsite-moment="page" data-shipsite-reason="choose-plan">
                  {c.popular ? <p className="plan-popular">{ui.planPopular}</p> : null}
                  <h3>{c.title}</h3>
                  <PlanSizes rows={c.rows} buyLabel={c.buy} variant={c.variant} groupLabel={`${c.title} sizes`} name={`plan-size-${c.title}`.replace(/\s+/g, "-").toLowerCase()} />
                </article>
              ))
            : columns.map((c) => (
                <article className="plan-card" key={c.title} data-plan={c.title}>
                  <h3>{c.title}</h3>
                  <p className="plan-paused">{ui.planComingSoon}</p>
                </article>
              ))}
        </div>
        <OfferNote />
        {sellable ? <PaywallShown moment="page" reason="choose-plan" offer="creator-intro" /> : null}
        <p className="manage-note">
          Already subscribed? <a data-shipsite-billing-portal href="/api/pay/portal">Manage or cancel your subscription</a> (also in your account menu).
        </p>
        <p className="manage-note">
          Bought a plan as a guest? <a data-shipsite-restore-purchase href="/api/auth/google/start?returnTo=%2Fpricing%2F">Restore your purchase</a> — sign in with the same Google account you paid from and your plan returns on this device.
        </p>
      </section>
      <DocBody sections={rest} />
      {content.faq?.length ? (
        <div id={faqSection?.id}>
        <FaqList faq={content.faq} title={faqSection?.title ?? "Questions"} intro={faqSection?.body} />
      </div>
      ) : null}
      <BackToTool href="/#tool">{ui.closingAction}</BackToTool>
    </div>
    </SiteChrome>
  );
}
