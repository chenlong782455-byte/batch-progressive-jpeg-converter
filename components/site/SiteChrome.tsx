"use client";

import { useState } from "react";
import type { SiteConfig } from "@/lib/site-config";
import { AccountArea } from "@/components/AccountArea";
import { uiStringsFor } from "@/lib/ui-strings";

type Props = { config: SiteConfig; currentPath: string };

function isCurrent(href: string, path: string): boolean {
  const a = href.endsWith("/") ? href : `${href}/`;
  const b = path.endsWith("/") ? path : `${path}/`;
  return a === b;
}

export function SiteHeader({ config, currentPath }: Props) {
  const [open, setOpen] = useState(false);
  const strings = uiStringsFor(config.language || "en");
  const nav = config.nav || [];
  return (
    <header className="site-header">
      <a className="skip" href="#content">{strings.skipToContent}</a>
      <div className="header-inner">
        <a className="brand" href="/">
          {config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : null}
          <span>{config.brandName}</span>
        </a>
        <nav className="nav" aria-label="Primary">
          {nav.map((item) => (
            <a key={item.href} href={item.href} aria-current={isCurrent(item.href, currentPath) ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="header-end">
          <div className="header-account"><AccountArea /></div>
          <button type="button" className="menu-btn" aria-expanded={open} aria-controls="site-menu" aria-label={open ? strings.menuClose : strings.menuOpen} onClick={() => setOpen((v) => !v)}>
            {open ? "✕" : "☰"}
          </button>
        </div>
      </div>
      <div id="site-menu" className={open ? "menu open" : "menu"}>
        {nav.map((item) => (
          <a key={item.href} href={item.href} aria-current={isCurrent(item.href, currentPath) ? "page" : undefined} onClick={() => setOpen(false)}>
            {item.label}
          </a>
        ))}
        <AccountArea layout="list" />
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups || [];
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-groups">
          {groups.map((group) => (
            <div key={group.title}>
              <strong>{group.title}</strong>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}><a href={link.href}>{link.label}</a></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {config.footerNote ? <p className="footer-note">{config.footerNote}</p> : null}
      </div>
    </footer>
  );
}
