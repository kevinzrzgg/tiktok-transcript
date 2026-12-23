import content from "@/content/refund.json";
import { PageIntro, DocBody, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function RefundRequestPage() {
  const cta = content.ctas?.find((c) => c.primary) ?? content.ctas?.[0];
  return (
    <SiteChrome config={config} path="/refund/">
      <div className="page legal-page">
        <PageIntro content={content} />
        {cta ? (
          <p className="page-actions">
            <a className={cta.primary === false ? "btn btn-quiet" : "btn btn-primary"} href={cta.href}>{cta.label}</a>
          </p>
        ) : null}
        <DocBody sections={content.sections} />
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
