"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import config from "@/lib/site-config.json";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";
import SiteMenu from "./SiteMenu";

type NavLink = { label: string; href: string };

const ui = uiStringsFor("en");

function BrandMark() {
  return config.brandLogo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="ss-brand-mark" src={config.brandLogo} alt="" width="28" height="28" />
  ) : (
    <svg className="ss-brand-mark" viewBox="0 0 64 64" aria-hidden="true" width="28" height="28">
      <rect x="6" y="6" width="52" height="52" rx="12" fill="#14140f" />
      <rect x="14" y="18" width="36" height="9" rx="3" fill="#ffcf1f" />
      <rect x="14" y="31" width="26" height="9" rx="3" fill="#ffcf1f" opacity=".7" />
      <rect x="14" y="44" width="20" height="4" rx="2" fill="#fff" />
    </svg>
  );
}

type HeaderProps = { config?: SiteConfig; currentPath?: string; path?: string };

/** Site header: brand, the nav with aria-current from the route, the phone menu. */
export function SiteHeader({ currentPath, path }: HeaderProps) {
  const pathname = usePathname();
  const links: NavLink[] = (config as SiteConfig).nav ?? [];
  const here = currentPath ?? path ?? pathname ?? "/";
  const linkFor = (href: string) => (href === "/" ? here === "/" : here === href || here.startsWith(href));
  return (
    <header className="ss-header" data-chrome="site">
      <div className="ss-container ss-bar">
        <a className="ss-skip" href="#main">{ui.skipToContent}</a>
        <a className="ss-brand" href="/"><BrandMark />{ui.brandName}</a>
        <nav className="ss-nav" aria-label="Main">
          {links.map((link) => (
            <a key={link.href} href={link.href} aria-current={linkFor(link.href) ? "page" : undefined}>{link.label}</a>
          ))}
        </nav>
        <SiteMenu links={links} current={here} />
      </div>
    </header>
  );
}

export function SiteFooter() {
  const groups = (config as SiteConfig).footerGroups ?? [];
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
          <span>{ui.brandName}</span>
          {config.footerNote ? <p>{config.footerNote}</p> : null}
        </div>
      </div>
    </footer>
  );
}

export type SiteChromeProps = { path?: string; children: ReactNode };

/** Header and footer around a page's main content. */
export function SiteChrome({ path, children }: SiteChromeProps) {
  return (
    <>
      <SiteHeader path={path} />
      {children}
      <SiteFooter />
    </>
  );
}

export { uiStringsFor, formatMessage };
export type { NavLink };
