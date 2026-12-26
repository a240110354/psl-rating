// The home page: the PSL rating tool fills the first screen, the short answer
// sits directly under it, then the visitor's questions in content order, and
// the page ends back at the tool. Every word comes from content/home.json.
import { inline } from "@/components/Layout";
import { Fragment } from "react";
import {
  Closing,
  Faq,
  HeroTool,
  Points,
  Section,
  type FaqEntry,
} from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import PslRatingTool from "./PslRatingTool";
import type { NativeRouteProps } from "./registry";
import type { PageTable } from "@/lib/content";

/** "1. Choose a photo" -> "Choose a photo"; the ordered list adds the number. */
function stepTitle(title: string): string {
  return title.replace(/^\s*\d+[.)]\s*/, "");
}

/** The tier chart: the kit scrolls it inside its own frame; its published
 *  source is linked once in the caption and its check date stated once. */
function TierTable({ table }: { table: PageTable }) {
  const caption = table.caption ?? "";
  const parts = caption.split("PSL Scale");
  return (
    <>
      <table>
        {caption ? (
          <caption>
            {parts.map((part, index) => (
              <Fragment key={index}>
                {part}
                {index < parts.length - 1 ? (
                  <a href="https://pslscale.com/" rel="noopener">PSL Scale</a>
                ) : null}
              </Fragment>
            ))}
          </caption>
        ) : null}
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={row.recordKey ?? index}>
              {row.cells.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <p className="psl-table-note">
          Chart last checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>.
        </p>
      ) : null}
    </>
  );
}

export function HomePage({ route, content, config }: NativeRouteProps) {
  const strings = uiStringsFor(config.language);
  const faqItems: FaqEntry[] = (content.faq ?? []).map((entry, index) => ({
    key: `faq-${index}`,
    question: entry.question,
    answer: entry.answer,
  }));

  // The page's closing actions: the content's own CTA list — primary as the
  // site's button (the tool's own verb, back to the tool), the rest as quiet
  // text links beside it.
  const closingActions = (
    <>
      {content.ctas
        .filter((cta) => cta.primary)
        .map((cta) => (
          <a key={cta.href} className="psl-btn" href={cta.href}>{cta.label}</a>
        ))}
      {content.ctas
        .filter((cta) => !cta.primary)
        .map((cta) => (
          <a key={cta.href} href={cta.href}>{cta.label}</a>
        ))}
    </>
  );

  return (
    <>
      <SiteSkipLink language={config.language} />
      <SiteHeader config={config} route={route} />
      <main id="main">
        <HeroTool id="psl-tool" title={content.h1} intro={inline(content.heroText)}>
          <PslRatingTool strings={strings} privacyHref="/privacy/" />
        </HeroTool>

        {content.sections.map((section) => {
          if (section.id === "get-started") {
            return (
              <Closing
                key={section.id}
                id={section.id}
                title={section.title}
                line={inline(section.body)}
                action={closingActions}
              />
            );
          }
          return (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              band={section.id === "scale-overview"}
            >
              <p>{inline(section.body)}</p>
              {section.steps?.length ? (
                <Points
                  ordered
                  items={section.steps.map((step) => ({
                    key: step.title,
                    title: stepTitle(step.title),
                    text: step.body,
                  }))}
                />
              ) : null}
              {section.items?.length ? (
                <Points
                  items={section.items.map((item) => ({
                    key: item.title,
                    title: item.title,
                    text: item.body,
                  }))}
                />
              ) : null}
              {section.table ? <TierTable table={section.table} /> : null}
              {section.id === "faq" && faqItems.length ? (
                <Faq items={faqItems} />
              ) : null}
            </Section>
          );
        })}
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export default HomePage;
