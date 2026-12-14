import content from "@/content/refunds.json";
import { Prose } from "@/components/site/Prose";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function RefundsPage() {
  return (
    <SiteChrome config={config} path="/refunds/">
      <div className="page legal-page">
        <PageIntro content={content} />
        <DocBody sections={content.sections} />
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
