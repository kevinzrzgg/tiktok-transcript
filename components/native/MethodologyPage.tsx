import { Fragment } from "react";
import content from "@/content/methodology.json";
import { Prose, SectionBody } from "@/components/site/Prose";
import { PageIntro, FaqList, BackToTool } from "@/components/site/DocPage";
import { SiteChrome } from "@/components/site/SiteChrome";
import { siteConfig as config } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

const ui = uiStringsFor("en");

type PageSection = import("@/lib/content").PageSection;

// The page's one picture: the two paths a video takes, drawn in code.
function Paths() {
  return (
    <svg className="method-paths" viewBox="0 0 720 260" role="img" aria-labelledby="paths-t paths-d">
      <desc id="paths-d">A video goes to the captions already in the file, or to the speech model on the device. Paid plans send it to the cloud model.</desc>
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M170 130H240" />
        <path d="M240 130V60H320" />
        <path d="M240 130V200H320" />
        <path d="M520 60H600" />
        <path d="M520 200H600" />
      </g>
      <g fontFamily="inherit" fontSize="15">
        <rect x="20" y="100" width="150" height="60" rx="10" fill="var(--surface)" />
        <text x="95" y="135" textAnchor="middle" fill="currentColor">Video</text>
        <rect x="320" y="30" width="200" height="60" rx="10" fill="var(--surface)" />
        <text x="420" y="65" textAnchor="middle" fill="currentColor">Captions in the file</text>
        <rect x="320" y="170" width="200" height="60" rx="10" fill="var(--surface)" />
        <text x="420" y="205" textAnchor="middle" fill="currentColor">Speech model</text>
        <text x="660" y="65" textAnchor="middle" fill="currentColor">Text</text>
        <text x="660" y="205" textAnchor="middle" fill="currentColor">Text + times</text>
      </g>
    </svg>
  );
}

export default function MethodologyPage() {
  const [first, ...rest] = content.sections as unknown as PageSection[];
  const norm = (s: PageSection): PageSection => ({
    ...s,
    items: Array.isArray(s.items)
      ? (s.items as unknown[]).map((it) => (typeof it === "string" ? { title: it, body: "" } : it)) as PageSection["items"]
      : undefined,
  });
  return (
    <SiteChrome config={config} path="/methodology/">
    <div className="page">
      <PageIntro content={content} />
      <section id={first.id} className="method-lead" aria-labelledby={`${first.id}-h`}>
        <h2 id={`${first.id}-h`}>{first.title}</h2>
        <div className="method-lead-grid">
          <div><SectionBody section={norm(first)} /></div>
          <Paths />
        </div>
      </section>
      {rest.map((s, i) => (
        <section key={s.id} id={s.id} className="doc-section" aria-labelledby={`${s.id}-h`} data-tone={i % 2 ? "step" : undefined}>
          <h2 id={`${s.id}-h`}>{s.title}</h2>
          <SectionBody section={norm(s)} />
        </section>
      ))}
      <BackToTool>{ui.closingAction}</BackToTool>
    </div>
    </SiteChrome>
  );
}
