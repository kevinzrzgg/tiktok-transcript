"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor, formatMessage } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";
import { SiteEvents } from "@/components/SiteEvents";

type NavLink = { label: string; href: string };
type NavGroup = { label: string; items: NavLink[] };

const ui = uiStringsFor("en");

function BrandMark({ logo }: { logo?: string }) {
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="ss-brand-mark" src={logo} alt="" width="30" height="30" />
  ) : (
    <svg className="ss-brand-mark" viewBox="0 0 64 64" aria-hidden="true" width="30" height="30">
      <rect x="4" y="4" width="56" height="56" rx="14" fill="#6ee7a8" />
      <path d="M28 22 L28 42 L44 32 Z" fill="#0f2317" />
    </svg>
  );
}

export type SiteHeaderProps = {
  config: SiteConfig;
  currentPath?: string;
  path?: string;
};

/**
 * Site header: brand, config.nav with aria-current from the route, the Guides
 * menu (config.navGroups) and the account — one row at every width (the owner,
 * 2026-12-13: the header stays slim; the inner pages live in the footer).
 */
export function SiteHeader({ config, currentPath, path }: SiteHeaderProps) {
  // The native pages render their own chrome, not the kit Header that mounts the watcher, so the
  // measurement kit (page_view, tool steps, paywall_shown) starts here. One mount watches the page.
  const pathname = usePathname();
  const links: NavLink[] = config.nav ?? [];
  const groups: NavGroup[] = config.navGroups ?? [];
  const here = currentPath ?? path ?? pathname ?? "/";
  const linkFor = (href: string) => (href === "/" ? here === "/" : here === href || here.startsWith(href));
  return (
    <header className="ss-header" data-chrome="site">
      <SiteEvents />
      <div className="ss-container ss-bar">
        <a className="ss-skip" href="#main">{ui.skipToContent}</a>
        <a className="ss-brand" href="/" aria-label={`${ui.brandName} home`}>
          <BrandMark logo={config.brandLogo ?? undefined} />
          <span className="ss-brand-name">{ui.brandName}</span>
        </a>
        <nav className="ss-nav" aria-label="Main">
          {links.map((link) => (
            <a key={link.href} href={link.href} aria-current={linkFor(link.href) ? "page" : undefined}>{link.label}</a>
          ))}
          {groups.map((group) => (
            <details key={group.label} className="ss-nav-menu">
              <summary>
                {group.label}
                <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 3 L5 7 L9 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </summary>
              <div className="ss-nav-panel">
                {group.items.map((link) => (
                  <a key={link.href} href={link.href} aria-current={linkFor(link.href) ? "page" : undefined}>{link.label}</a>
                ))}
              </div>
            </details>
          ))}
        </nav>
        <div className="ss-account"><AccountArea /></div>
      </div>
    </header>
  );
}

export type SiteFooterProps = { config: SiteConfig };

/** Footer: every published page in its group, plus the site's mailbox as a link. */
export function SiteFooter({ config }: SiteFooterProps) {
  const groups = config.footerGroups ?? [];
  const email = `hello@${config.domain}`;
  const note = config.footerNote ?? "";
  const at = note.indexOf(email);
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
          {at >= 0 ? (
            <p>
              {note.slice(0, at)}
              <a href={`mailto:${email}`}>{email}</a>
              {note.slice(at + email.length)}
            </p>
          ) : note ? (
            <p>{note}</p>
          ) : null}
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
