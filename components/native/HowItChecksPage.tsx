import type { NativeRouteProps } from './registry';
import { Passage, Questions, renderCopy } from './Copy';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import JpegCheck from './JpegCheck';

export default function HowItChecksPage({ config, content }: NativeRouteProps) {
  const last = content.sections.find((section) => section.id === 'last-updated');
  const rest = content.sections.filter((section) => section.id !== 'last-updated');
  return (
    <>
      <SiteHeader config={config} currentPath="/how-it-checks/" />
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
              {section.id === 'check-entry' && <JpegCheck />}
            </section>
          ))}
          {last && (
            <section id={last.id}>
              <h2>{last.title}</h2>
              <p>{renderCopy(last.body)} <time dateTime="2026-12-17">2026-12-17</time></p>
            </section>
          )}
          <Questions faq={content.faq} title="Questions" />
          <p className="page-return"><a href="#check">Check this JPEG</a></p>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
