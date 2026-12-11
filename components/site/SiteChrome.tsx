"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";
import SiteMenu from "./SiteMenu.tsx";
import { AccountArea } from "@/components/AccountArea";
import { SiteEvents } from "@/components/SiteEvents";

type NavLink = { label: string; href: string };

const ui = uiStringsFor("en");

function BrandMark({ logo }: { logo?: string }) {
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="ss-brand-mark" src={logo} alt="" width="28" height="28" />
  ) : (
    <svg className="ss-brand-mark" viewBox="0 0 64 64" aria-hidden="true" width="28" height="28">
      <rect x="6" y="6" width="52" height="52" rx="12" fill="#14140f" />
      <rect x="14" y="18" width="36" height="9" rx="3" fill="#ffcf1f" />
      <rect x="14" y="31" width="26" height="9" rx="3" fill="#ffcf1f" opacity=".7" />
      <rect x="14" y="44" width="20" height="4" rx="2" fill="#fff" />
    </svg>
  );
}

export type SiteHeaderProps = {
  config: SiteConfig;
  currentPath?: string;
  path?: string;
};

/** Site header: brand, config.nav with aria-current from the route, the account, the phone menu. */
export function SiteHeader({ config, currentPath, path }: SiteHeaderProps) {
  // The native pages render their own chrome, not the kit Header that mounts the watcher, so the
  // measurement kit (page_view, tool steps, paywall_shown) starts here. One mount watches the page.
  const pathname = usePathname();
  const links: NavLink[] = config.nav ?? [];
  const here = currentPath ?? path ?? pathname ?? "/";
  const linkFor = (href: string) => (href === "/" ? here === "/" : here === href || here.startsWith(href));
  return (
    <header className="ss-header" data-chrome="site">
      <SiteEvents />
      <div className="ss-container ss-bar">
        <a className="ss-skip" href="#main">{ui.skipToContent}</a>
        <a className="ss-brand" href="/"><BrandMark logo={config.brandLogo ?? undefined} />{ui.brandName}</a>
        <nav className="ss-nav" aria-label="Main">
          {links.map((link) => (
            <a key={link.href} href={link.href} aria-current={linkFor(link.href) ? "page" : undefined}>{link.label}</a>
          ))}
        </nav>
        <div className="ss-account"><AccountArea /></div>
        <SiteMenu links={links} current={here} />
      </div>
    </header>
  );
}

export type SiteFooterProps = { config: SiteConfig };

export function SiteFooter({ config }: SiteFooterProps) {
  const groups = config.footerGroups ?? [];
  return (
    <footer className="ss-footer" data-chrome="site">
      <div className="ss-container">
        <div className="ss-footer-columns">
          {groups.map((group) => (
            <div className="ss-footer-group" key={group.title}>
              <p className="ss-footer-title">{group.title}</p>
              <ul>
                {group.links.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className="ss-footer-small">
          <span>{config.brandName}</span>
          {config.footerNote ? <p>{config.footerNote}</p> : null}
        </div>
      </div>
    </footer>
  );
}

export type SiteChromeProps = { config: SiteConfig; path?: string; children: ReactNode };

/** Header and footer around a page's main content. */
export function SiteChrome({ config, path, children }: SiteChromeProps) {
  return (
    <>
      <SiteHeader config={config} path={path} />
      {children}
      <SiteFooter config={config} />
    </>
  );
}

export { uiStringsFor, formatMessage };
export type { NavLink };
