import { BatchTool } from './BatchTool';
import type { NativeRouteProps } from './registry';
import { Passage, Questions, renderCopy } from './Copy';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { uiStringsFor } from '@/lib/ui-strings';

// Tool-variant page: the same on-device engine as the homepage, preset for the
// plain-JPG job (baseline output; progressive stays one select away). The words
// are the copy agent's content/batch-convert-images-to-jpg.json, rendered as is.
export default function BatchConvertImagesToJpgPage({ config, content, route }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const last = route?.lastModified;
  return (
    <>
      <SiteHeader config={config} currentPath="/batch-convert-images-to-jpg/" />
      <main id="main-content" className="wrap">
        <div data-tool="batch-jpeg" data-capability="batch-jpeg" data-operation="client-image">
          <h1>{content.h1}</h1>
          <p className="lede">{renderCopy(content.heroText)}</p>
          <BatchTool t={t} defaultMode="baseline" />
        </div>
        <div className="home-reading">
          {content.sections.map((section) => (
            <section id={section.id} key={section.id} className="lesson reading">
              <Passage section={section} />
            </section>
          ))}
          <Questions faq={content.faq} title="Questions" id="related-questions" />
          {last && (
            <p className="page-meta">
              Last updated <time dateTime={last}>{last}</time>
            </p>
          )}
          {content.ctas.length > 0 && (
            <p className="page-return">
              {content.ctas.map((cta) => (
                <a key={cta.href} href={cta.href}>{cta.label}</a>
              ))}
            </p>
          )}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
