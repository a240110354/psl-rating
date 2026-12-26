// The cookie policy as a document: the site sets no non-essential cookies,
// so the policy is short — what counts instead of analytics cookies, and the
// non-affiliation note.
import { Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

export function CookiesPage({ route, content, config }: NativeRouteProps) {
  const updated =
    typeof content.schema?.dateModified === "string" ? content.schema.dateModified : null;
  return (
    <>
      <SiteSkipLink language={config.language} />
      <SiteHeader config={config} route={route} />
      <main id="main">
        <div className="psl-page-head ss-container">
          <h1>{content.h1}</h1>
          <p className="psl-lead">{inline(content.heroText)}</p>
          {updated ? (
            <p className="psl-page-meta">
              Updated <time dateTime={updated}>{updated}</time>.
            </p>
          ) : null}
        </div>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            <p>{inline(section.body)}</p>
          </Section>
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export default CookiesPage;
