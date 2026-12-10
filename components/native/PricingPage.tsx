import content from "@/content/pricing.json";
import config from "@/lib/site-config.json";
import { Prose } from "@/components/site/Prose";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { uiStringsFor } from "@/lib/ui-strings";
import { OfferNote } from "@/components/OfferNote";

const ui = uiStringsFor("en");

// Tier cards from the plans section: Free beside Pro and Studio, yearly under each.
export default function PricingPage() {
  const plans = content.sections.find((s) => s.id === "plans");
  const tiers = plans?.items ?? [];
  const free = tiers.filter((t) => /free/i.test(t.title));
  const monthly = tiers.filter((t) => !/free|yearly/i.test(t.title));
  const yearly = tiers.filter((t) => /yearly/i.test(t.title));
  const rest = content.sections.filter((s) => s.id !== "plans");
  const sellable = config.publicSalesAllowed !== false;
  // Tier ids are the pricing contract's; the Worker charges the price bound to each.
  const tierIds: Record<string, string> = { Pro: "pro", "Pro (yearly)": "pro-annual", Studio: "studio", "Studio (yearly)": "studio-annual", "100 minutes": "pack-100" };
  const card = (t: { title: string; body: string }) => {
    const isFree = /free/i.test(t.title);
    const tier = tierIds[t.title];
    return (
      <article className={"plan-card" + (tier === "pro" ? " plan-card-popular" : "")} key={t.title} data-plan={t.title}>
        {tier === "pro" ? <p className="plan-popular">{ui.planPopular}</p> : null}
        <h3>{t.title}</h3>
        <p>
          <Prose text={t.body} />
        </p>
        {isFree ? (
          <a className="plan-cta" href="/">{ui.planFree}</a>
        ) : !sellable || !tier ? (
          <p className="plan-paused">{ui.planComingSoon}</p>
        ) : (
          <a className="plan-cta" data-shipsite-checkout href={`/api/pay/checkout?plan=${tier}`}>
            {tier === "pack-100" ? ui.planChoosePack : `${ui.planChoose} ${t.title.replace(/ \(yearly\)/, "")}`}
          </a>
        )}
      </article>
    );
  };
  return (
    <div className="page pricing-page">
      <PageIntro content={content} />
      <section className="plans-block" id={plans?.id} aria-labelledby="plans-h">
        <h2 id="plans-h">{plans?.title ?? "Plans"}</h2>
        {plans?.body ? <p className="plans-lede"><Prose text={plans.body} /></p> : null}
        {!sellable ? <p className="plans-paused">{ui.pricingPaused}</p> : null}
        <div className="plan-grid">
          {free.map(card)}
          {monthly.map(card)}
        </div>
        <div className="plan-grid plan-grid-yearly">
          {yearly.map(card)}
        </div>
        <OfferNote />
        <p className="manage-note">
          Already subscribed? <a data-shipsite-billing-portal href="/api/pay/portal">Manage or cancel your subscription</a> (also in your account menu).
        </p>
      </section>
      <DocBody sections={rest} />
      {content.faq?.length ? <FaqList faq={content.faq} /> : null}
      <BackToTool>{ui.closingAction}</BackToTool>
    </div>
  );
}
