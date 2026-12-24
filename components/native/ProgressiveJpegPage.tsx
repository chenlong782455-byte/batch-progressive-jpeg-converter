import type { NativeRouteProps } from './registry';
import { Questions, SectionTable, renderCopy } from './Copy';
import { Section, Points } from '../Layout';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';

/* Each reading section pairs its prose with what shows the claim: a figure
   or table in the kit's aside, so no screen leaves an empty half. The hex
   and size figures hold the real numbers measured from the sample batch. */
const paintAside = (
  <figure>
    <div className="ss-scroll" tabIndex={0} role="region" aria-label="Paint order by frame marker">
      <table className="ss-keycol">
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
const hexAside = (
  <figure>
    <div className="ss-scroll" tabIndex={0} role="region" aria-label="File header bytes before and after conversion">
      <table className="ss-keycol">
        <caption>earth.jpg, 1920 × 1920, read byte by byte</caption>
        <thead><tr><th scope="col">In the file</th><th scope="col">Baseline, before</th><th scope="col">Progressive, after</th></tr></thead>
        <tbody>
          <tr><td>Frame marker</td><td><code>FF C0</code> at byte 140</td><td><code>FF C2</code> at byte 158</td></tr>
          <tr><td>Frame header bytes</td><td><code>ff c0 00 11 08 07 80 07 80 03 …</code></td><td><code>ff c2 00 11 08 07 80 07 80 03 …</code></td></tr>
          <tr><td>Scans</td><td>1</td><td>10</td></tr>
          <tr><td>First scan header</td><td><code>ff da 00 0c 03 01 00 02 11 03 11 00 3f 00</code></td><td><code>ff da 00 0c 03 01 00 02 10 03 10 00 00 01</code></td></tr>
        </tbody>
      </table>
    </div>
    <figcaption>The frame header changes in one byte — <code>C0</code> to <code>C2</code>; dimensions (<code>07 80</code> = 1920), components and every table are carried over. The first of the ten new scans is a DC-only pass.</figcaption>
  </figure>
);
const sizeAside = (
  <figure>
    <div className="ss-scroll" tabIndex={0} role="region" aria-label="Batch size before and after">
      <table>
        <caption>The example batch, progressive output, one run</caption>
        <thead><tr><th scope="col">File</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
        <tbody>
          <tr><td>earth.jpg</td><td>564,059</td><td>531,358</td><td>−5.80%</td></tr>
          <tr><td>station.jpg</td><td>531,888</td><td>510,404</td><td>−4.04%</td></tr>
          <tr><td>lake.jpg</td><td>602,815</td><td>569,208</td><td>−5.58%</td></tr>
          <tr><td>golden-gate.jpg</td><td>660,545</td><td>660,545</td><td>already SOF2 — kept as-is</td></tr>
        </tbody>
      </table>
    </div>
    <figcaption>Bytes counted before and after the run; the already-progressive file is delivered as the original bytes, not rewritten.</figcaption>
  </figure>
);
const destAside = (
  <figure>
    <div className="ss-scroll" tabIndex={0} role="region" aria-label="Scan mode by destination">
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
    <div className="ss-scroll" tabIndex={0} role="region" aria-label="Start-of-frame marker verdicts">
      <table className="ss-keycol">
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
  const hex = byId.get('hex-header');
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
            <Section id={paint.id} title={paint.title} aside={paintAside}>
              <p>{renderCopy(paint.body)}</p>
            </Section>
          )}
          {hex && (
            <Section id={hex.id} title={hex.title} aside={hexAside}>
              <p>{renderCopy(hex.body)}</p>
              {hex.items && <Points items={hex.items} />}
            </Section>
          )}
          {run && (
            <Section id={run.id} title={run.title} aside={run.table ? <div className="ss-scroll" tabIndex={0} role="region" aria-label="Per-file batch results"><SectionTable table={run.table} /></div> : undefined}>
              <p>{renderCopy(run.body)}</p>
              {run.steps && (
                <ol>{run.steps.map((x, i) => <li key={i}><strong>{renderCopy(x.title)}</strong>{x.body && <p>{renderCopy(x.body)}</p>}</li>)}</ol>
              )}
            </Section>
          )}
          {limits && (
            <Section id={limits.id} title={limits.title} aside={sizeAside}>
              <p>{renderCopy(limits.body)}</p>
              {limits.items && <Points items={limits.items} />}
            </Section>
          )}
          {when && (
            <Section id={when.id} title={when.title} aside={destAside}>
              <p>{renderCopy(when.body)}</p>
            </Section>
          )}
          {verify && (
            <Section id={verify.id} title={verify.title} aside={markerAside}>
              <p>{renderCopy(verify.body)}</p>
              {verify.items && <Points items={verify.items} />}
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
