"use client";

import { useState } from "react";
import { uiStringsFor } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";

const ui = uiStringsFor("en");

/** The phone menu: one button opening one drawer with the nav links. */
export default function SiteMenu({ links, current }: { links: { label: string; href: string }[]; current: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ss-menu">
      <button
        type="button"
        className="ss-menu-btn"
        aria-expanded={open}
        aria-controls="ss-menu-panel"
        onClick={() => setOpen(!open)}
      >
        {open ? ui.menuClose : ui.menuOpen}
      </button>
      {open ? (
        <div className="ss-menu-panel" id="ss-menu-panel">
          <nav aria-label="Phone">
            {links.map((link) => (
              <a key={link.href} href={link.href} aria-current={link.href === current || (link.href !== "/" && current.startsWith(link.href)) ? "page" : undefined}>{link.label}</a>
            ))}
          </nav>
          <AccountArea layout="list" />
        </div>
      ) : null}
    </div>
  );
}
