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
  const rest = content.sections.filter((s) => s.id !== "plans");
  const sellable = config.publicSalesAllowed !== false;
  const bodyFor = (title: string) => tiers.find((t) => t.title === title)?.body;
  const minutes = (n: number) => fill(ui.planMinutesMonth, { minutes: String(n) });
  const perMinute = (price: string) => fill(ui.planPerMinute, { price });

  // Column data: each row's note is the frozen plan copy it describes; the
  // prices here are the ones checkout charges (the $1.29 first month is the
  // contract's pro-intro offer for new customers).
  const columns: { title: string; buy: string; popular?: boolean; variant?: "period"; rows: PlanSizeRow[] }[] = [
    {
      title: "Pro",
      buy: `${ui.planChoose} Pro`,
      popular: true,
      variant: "period",
      rows: [
        {
          tier: "pro",
          benefit: "No more waiting on your own device — long videos go to the cloud and the transcript comes back in minutes.",
          label: ui.planMonthly,
          minutes: minutes(120),
          price: "$1.29 first month, then $9 a month",
          perMinute: perMinute("7.5¢"),
          note: bodyFor("Pro"),
          intro: { amount: "$1.29", badge: "First month", then: "then", regular: "$9" },
        },
        {
          tier: "pro-annual",
          benefit: "The same cloud speed as monthly Pro, with one checkout a year instead of a monthly bill.",
          label: "Annual",
          minutes: minutes(120),
          price: "$7.50 a month, billed $90 a year",
          perMinute: perMinute("6.25¢"),
          note: bodyFor("Pro yearly — best value"),
          save: "Save ~17%",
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
          benefit: "For the weeks when everything uploads at once — four times the Pro allowance, so the minute counter never slows you down.",
          label: ui.planMonthly,
          minutes: minutes(480),
          price: "$24 a month",
          perMinute: perMinute("5¢"),
          spec: "5¢/audio minute — 480 minutes covers about 48 ten-minute videos a month",
          note: bodyFor("Studio"),
        },
        {
          tier: "studio-annual",
          benefit: "All of Studio's headroom with one checkout a year — no monthly bill to think about.",
          label: "Annual",
          minutes: minutes(480),
          price: "$20 a month, billed $240 a year",
          perMinute: perMinute("4.2¢"),
          note: bodyFor("Studio yearly"),
          save: "Save ~17%",
          ctaPrice: "$240 a year",
        },
      ],
    },
    {
      title: "120 minutes",
      buy: ui.planChoosePack,
      rows: [
        {
          tier: "pack-120",
          benefit: "Buy the minutes once and use them whenever you need — they never expire, so there is no subscription.",
          label: ui.planOnce,
          minutes: fill(ui.planMinutesOnce, { minutes: "120" }),
          price: "$12 once",
          perMinute: perMinute("10¢"),
          note: bodyFor("120-minute pack"),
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
        {sellable ? <PaywallShown moment="page" reason="choose-plan" offer="pro-intro" /> : null}
        <p className="manage-note">
          Already subscribed? <a data-shipsite-billing-portal href="/api/pay/portal">Manage or cancel your subscription</a> (also in your account menu).
        </p>
        <p className="manage-note">
          Bought a plan as a guest? <a data-shipsite-restore-purchase href="/api/auth/google/start?returnTo=%2Fpricing%2F">Restore your purchase</a> — sign in with the same Google account you paid from and your plan returns on this device.
        </p>
      </section>
      <DocBody sections={rest} />
      {content.faq?.length ? <FaqList faq={content.faq} /> : null}
      <BackToTool href="/#tool">{ui.closingAction}</BackToTool>
    </div>
    </SiteChrome>
  );
}
