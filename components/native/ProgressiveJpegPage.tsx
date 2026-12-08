import type { NativeRouteProps } from './registry';
import { Passage, renderCopy } from './Copy';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';

export default function ProgressiveJpegPage({ route, content, config }: NativeRouteProps) {
  const last = content.sections.find((section) => section.id === 'last-updated');
  const rest = content.sections.filter((section) => section.id !== 'last-updated');
  return (
    <>
      <SiteHeader config={config} currentPath="/progressive-jpeg/" />
      <main id="main-content" className="paper-page wrap check-page">
        <article>
          <header className="inner-hero">
            <div>
              <h1>{content.h1}</h1>
              <p className="lede">{renderCopy(content.heroText)}</p>
            </div>
          </header>
          {rest.map((section) => (
            <section id={section.id} key={section.id}>
              <Passage section={section} />
            </section>
          ))}
          {last && route.lastModified && (
            <section id={last.id}>
              <h2>{last.title}</h2>
              <p>{renderCopy(last.body)} <time dateTime={route.lastModified}>{route.lastModified}</time></p>
            </section>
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
