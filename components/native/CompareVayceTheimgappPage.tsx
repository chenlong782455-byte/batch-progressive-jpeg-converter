import type { NativeRouteProps } from './registry';
import { Passage, Questions, renderCopy } from './Copy';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';

export default function CompareVayceTheimgappPage({ config, content, route }: NativeRouteProps) {
  const last = route?.lastModified;
  return (
    <>
      <SiteHeader config={config} currentPath="/compare/vayce-theimgapp-convertft/" />
      <main id="main-content" className="paper-page wrap check-page">
        <article>
          <header className="inner-hero">
            <div>
              <h1>{content.h1}</h1>
              <p className="lede">{renderCopy(content.heroText)}</p>
            </div>
          </header>
          {content.sections.map((section) => (
            <section id={section.id} key={section.id}>
              <Passage section={section} />
            </section>
          ))}
          <Questions faq={content.faq} title="Questions" id="related-reading" />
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
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
