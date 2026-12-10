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
  const card = (t: { title: string; body: string }) => {
    const id = t.title.toLowerCase().replace(/[^a-z]+/g, "-");
    return (
      <article className="plan-card" key={t.title} data-plan={t.title}>
        <h3>{t.title}</h3>
        <p>
          <Prose text={t.body} />
        </p>
        {!/free/i.test(t.title) && !sellable ? <p className="plan-paused">{ui.planComingSoon}</p> : null}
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
      </section>
      <DocBody sections={rest} />
      {content.faq?.length ? <FaqList faq={content.faq} /> : null}
      <BackToTool>{ui.closingAction}</BackToTool>
    </div>
  );
}
