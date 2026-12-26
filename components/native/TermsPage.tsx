// The terms of service as a document: nine sections in content order — use,
// the warranty boundary, liability, termination, whose content stays whose,
// and the rest — with the page rail the kit gives long reading pages.
import { Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

export function TermsPage({ route, content, config }: NativeRouteProps) {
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

export default TermsPage;
