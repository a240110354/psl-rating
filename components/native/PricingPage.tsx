// The pricing page: the three plans as cards (the free score and the two
// one-time report packs), the differences as one table, the billing questions
// as an FAQ, and the page ends back at the free score. This site launches
// free first — checkout is deferred in lib/site-config.json (no live keys,
// no domain yet) — so no plan card carries a checkout control: the page
// shows what each plan costs without selling anything it cannot charge for.
import {
  Closing,
  Faq,
  PlanCard,
  Plans,
  Section,
  inline,
  type FaqEntry,
} from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageTable } from "@/lib/content";
import type { NativeRouteProps } from "./registry";

/** The differences table: the first cell of each row is the row label, the
 *  rest are the three plans; the kit scrolls it inside its own frame. */
function PlanTable({ table }: { table: PageTable }) {
  return (
    <>
      <div className="ss-scroll">
        <table>
          {table.caption ? <caption>{table.caption}</caption> : null}
          <thead>
            <tr>
              <th scope="col"><span className="psl-sr">Plan</span></th>
              {table.columns.map((column) => (
                <th key={column} scope="col">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={index}>
                {row.cells.map((cell, cellIndex) =>
                  cellIndex === 0 ? (
                    <th key={cellIndex} scope="row">{cell}</th>
                  ) : (
                    <td key={cellIndex}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt ? (
        <p className="psl-fine">
          Prices checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>.
        </p>
      ) : null}
    </>
  );
}

/** "Full Report – $4.99 once" → { name: "Full Report", price: "$4.99",
 *  period: "once" }, the item's body split into the card's feature lines. */
function planParts(title: string, body: string) {
  const dashSplit = title.split(" – ");
  const name = dashSplit[0].trim();
  const price = title.match(/\$\d+\.\d{2}/)?.[0] ?? "$0";
  const period = dashSplit.length > 1 ? "once" : "1 score a day";
  const sentences = body.split(/(?<=\.)\s+/).filter(Boolean);
  return { name, price, period, sentences };
}

export function PricingPage({ route, content, config }: NativeRouteProps) {
  const strings = uiStringsFor(config.language);
  const faqItems: FaqEntry[] = (content.faq ?? []).map((entry, index) => ({
    key: `faq-${index}`,
    question: entry.question,
    answer: entry.answer,
  }));

  return (
    <>
      <SiteSkipLink language={config.language} />
      <SiteHeader config={config} route={route} />
      <main id="main">
        <div className="psl-page-head ss-container">
          <h1>{content.h1}</h1>
          <p className="psl-lead">{inline(content.heroText)}</p>
        </div>

        {content.sections.map((section) => {
          if (section.items?.length) {
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
                <Plans>
                  {section.items.map((item) => {
                    const { name, price, period, sentences } = planParts(item.title, item.body);
                    return (
                      <PlanCard
                        key={item.title}
                        name={name}
                        price={price}
                        period={period}
                        featured={name === "Full Report"}
                        features={sentences}
                      />
                    );
                  })}
                </Plans>
              </Section>
            );
          }
          if (section.table) {
            return (
              <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
                <PlanTable table={section.table} />
              </Section>
            );
          }
          return (
            <Section key={section.id} id={section.id} title={section.title}>
              <p>{inline(section.body)}</p>
              {section.id === "faq" && faqItems.length ? <Faq items={faqItems} /> : null}
            </Section>
          );
        })}

        <Closing
          id="use-free"
          title={strings.pricingCloseTitle}
          line={strings.pricingCloseLine}
          action={<a className="psl-btn" href="/">{strings.headerCta}</a>}
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export default PricingPage;
