"use client";

import { usePathname } from "next/navigation";
// The site's chrome: the header (brand mark, the nav row, one action on the
// right) and the footer (link groups and the small print). Both wrap the kit's
// Header/Footer, which mount SiteEvents themselves, so every page that renders
// this chrome carries the event kit. Pages render <SiteSkipLink/>,
// <SiteHeader/>, <main id="main">...</main>, <SiteFooter/>.
//
// This site launches free first: no sign-in and no checkout control appears
// anywhere in the chrome or on any page (done-criteria: free_first_entry_points).

import { Brand, Footer, Header } from "../Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { Route, SiteConfig } from "@/lib/site-config";

export function SiteSkipLink({ language }: { language: string }) {
  return (
    <a className="ss-skip-link" href="#main">
      {uiStringsFor(language).skipToContent}
    </a>
  );
}

export function SiteHeader({ config, route, currentPath }: { config: SiteConfig; route?: Route; currentPath?: string }) {
  const strings = uiStringsFor(config.language);
  const pathname = usePathname();
  const current = currentPath ?? pathname ?? route?.path ?? "/";
  return (
    <Header
      className="psl-header"
      menuLabel={strings.menuOpen}
      brand={<Brand className="psl-brand" name={strings.brandName} logo={config.brandLogo} href="/" />}
      links={config.nav.map((item) => (
        <a key={item.href} href={item.href} aria-current={item.href === current ? "page" : undefined}>
          {item.label}
        </a>
      ))}
      actions={
        <a className="psl-btn" href="/#psl-tool">
          {strings.headerCta}
        </a>
      }
    />
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  return (
    <Footer className="psl-footer" smallprint={<p>{config.footerNote}</p>}>
      {(config.footerGroups ?? []).map((group) => (
        <nav key={group.title} className="psl-footer-group" aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </Footer>
  );
}
