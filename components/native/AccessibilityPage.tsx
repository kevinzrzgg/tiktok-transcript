import content from "@/content/accessibility.json";
import { Prose } from "@/components/site/Prose";
import { PageIntro, DocBody, FaqList, BackToTool } from "@/components/site/DocPage";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

export default function AccessibilityPage() {
  return (
    <div className="page legal-page">
      <PageIntro content={content} />
      <DocBody sections={content.sections} />
      <BackToTool>{ui.closingAction}</BackToTool>
    </div>
  );
}
