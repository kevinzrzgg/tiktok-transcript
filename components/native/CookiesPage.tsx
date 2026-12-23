import content from "@/content/cookies.json";
import { PageIntro, DocBody, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function CookiesPage() {
  return (
    <SiteChrome config={config} path="/cookies/">
      <div className="page legal-page">
        <PageIntro content={content} />
        <DocBody sections={content.sections} />
        <BackToTool>{ui.closingAction}</BackToTool>
      </div>
    </SiteChrome>
  );
}
