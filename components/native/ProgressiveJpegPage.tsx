import type { NativeRouteProps } from './registry';
import { Questions, SectionTable, renderCopy } from './Copy';
import { Section, Points } from '../Layout';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';

/* Each reading section pairs its prose with what shows the claim: a figure
   or table in the kit's aside, so no screen leaves an empty half. */
const paintAside = (
  <figure>
    <div className="ss-scroll">
      <table>
        <caption>How the picture arrives</caption>
        <thead><tr><th scope="col">Frame marker</th><th scope="col">Paint order</th></tr></thead>
        <tbody>
          <tr><td>SOF0 — baseline</td><td>One scan, painted top to bottom</td></tr>
          <tr><td>SOF2 — progressive</td><td>Painted in passes: first blurry, then sharper, then sharp</td></tr>
        </tbody>
      </table>
    </div>
    <figcaption>The same pixels either way; only the layout of the scans differs.</figcaption>
  </figure>
);
const sizeAside = (
  <figure>
    <div className="ss-scroll">
      <table>
        <caption>A per-file row as the run shows it (example sizes)</caption>
        <thead><tr><th scope="col">File</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
        <tbody>
          <tr><td>summer-field.jpg</td><td>386 KB</td><td>374 KB</td><td>−3.1%</td></tr>
          <tr><td>street-portrait.jpg</td><td>512 KB</td><td>511 KB</td><td>−0.2%</td></tr>
          <tr><td>office-window.jpg</td><td>297 KB</td><td>306 KB</td><td>+3.0%</td></tr>
        </tbody>
      </table>
    </div>
    <figcaption>Your run puts the real numbers beside each original, per file.</figcaption>
  </figure>
);
const destAside = (
  <figure>
    <div className="ss-scroll">
      <table>
        <caption>Match the scan mode to the destination</caption>
        <thead><tr><th scope="col">Where the batch goes</th><th scope="col">Scan mode</th></tr></thead>
        <tbody>
          <tr><td>Web pages and photo-heavy sites</td><td>Progressive</td></tr>
          <tr><td>Old devices and email clients</td><td>Baseline</td></tr>
        </tbody>
      </table>
    </div>
  </figure>
);
const markerAside = (
  <figure>
    <div className="ss-scroll">
      <table>
        <caption>The start-of-frame marker the check reads</caption>
        <thead><tr><th scope="col">Bytes</th><th scope="col">Verdict</th></tr></thead>
        <tbody>
          <tr><td>FF C0</td><td>SOF0 — baseline JPEG</td></tr>
          <tr><td>FF C2</td><td>SOF2 — progressive JPEG</td></tr>
        </tbody>
      </table>
    </div>
    <figcaption>Read from the downloaded bytes on your device, not from the setting you chose.</figcaption>
  </figure>
);

export default function ProgressiveJpegPage({ config, content, route }: NativeRouteProps) {
  const last = route?.lastModified;
  const byId = new Map(content.sections.map((s) => [s.id, s]));
  const paint = byId.get('how-they-paint');
  const run = byId.get('run-the-batch');
  const limits = byId.get('limits');
  const when = byId.get('when-to-convert');
  const verify = byId.get('verify');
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
          {paint && (
            <Section id={paint.id} title={paint.title}>
              <p>{renderCopy(paint.body)}</p>
              {paint.items && <Points items={paint.items} />}
              {paintAside}
            </Section>
          )}
          {run && (
            <Section id={run.id} title={run.title} aside={run.table ? <div className="ss-scroll"><SectionTable table={run.table} /></div> : undefined}>
              <p>{renderCopy(run.body)}</p>
              {run.steps && (
                <ol>{run.steps.map((x, i) => <li key={i}><strong>{renderCopy(x.title)}</strong>{x.body && <p>{renderCopy(x.body)}</p>}</li>)}</ol>
              )}
            </Section>
          )}
          {limits && (
            <Section id={limits.id} title={limits.title}>
              <p>{renderCopy(limits.body)}</p>
              {limits.items && <Points items={limits.items} />}
              {sizeAside}
            </Section>
          )}
          {when && (
            <Section id={when.id} title={when.title} aside={destAside}>
              <p>{renderCopy(when.body)}</p>
              {when.items && <Points items={when.items} />}
            </Section>
          )}
          {verify && (
            <Section id={verify.id} title={verify.title}>
              <p>{renderCopy(verify.body)}</p>
              {verify.items && <Points items={verify.items} />}
              {markerAside}
            </Section>
          )}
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
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
