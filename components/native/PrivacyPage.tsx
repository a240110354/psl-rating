// The privacy policy as a document: what this site processes, who processes
// it, how long each kind of data is kept, the visitor's rights, and the one
// part that leaves the device (the paid report). Sections render in content
// order; the update date comes from the policy's own dateModified.
import { Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader, SiteSkipLink } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

export function PrivacyPage({ route, content, config }: NativeRouteProps) {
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

export default PrivacyPage;
