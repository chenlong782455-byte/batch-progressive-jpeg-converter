import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { BatchTool } from "./BatchTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { Section, Container, Cards, Points, Closing } from "@/components/Layout";
import { renderCopy } from "@/lib/copy";

const SAMPLE = [255, 216, 255, 219, 0, 67, 0, 8, 6, 6, 7, 6, 5, 8, 7, 7, 7, 9, 9, 8, 10, 12, 20, 13, 12, 11, 11, 12, 25, 18, 19, 15, 20, 29, 26, 31, 30, 29, 26, 28, 28, 32, 36, 46, 39, 32, 34, 44, 35, 28, 28, 40, 55, 41, 44, 48, 49, 52, 52, 52, 31, 39, 57, 61, 56, 50, 60, 46, 51, 52, 50, 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1, 17, 0, 255, 196, 0, 31, 0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 255, 218, 0, 8, 1, 1, 0, 0, 63, 0, 251, 213, 127, 255, 217];

export function HomePage({ content, config, route }: NativeRouteProps) {
  const strings = uiStringsFor(config.language || "en");
  const sections = content.sections || [];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="page">
        <Container>
          <div className="hero">
            <h1>{content.h1}</h1>
            <p className="lede hero-short">Drop JPEG, PNG, or WebP. Get a verified progressive JPEG zip.</p>
          </div>
          <div className="tool-wrap">
            <BatchTool
              strings={strings}
              sampleBytes={SAMPLE}
              sampleName="sample-baseline.jpg"
              sampleCredit="1×1 baseline JPEG. Files stay in this browser."
            />
          </div>
        </Container>
        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <div className="prose"><p>{renderCopy(section.body)}</p></div> : null}
            {section.items?.length ? (
              section.id === "what-you-get" || section.id === "two-ways" || section.id === "limits" ? (
                <Cards>
                  {section.items.map((item) => (
                    <article className="card" key={item.title}>
                      <h3>{item.title}</h3>
                      <p>{renderCopy(item.body || "")}</p>
                    </article>
                  ))}
                </Cards>
              ) : (
                <Points items={section.items.map((item) => ({ title: item.title, body: item.body }))} />
              )
            ) : null}
            {section.table ? (
              <div className="table-wrap">
                <table>
                  <caption>
                    {section.table.caption}
                    {section.table.lastCheckedAt ? <> · <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time></> : null}
                  </caption>
                  <thead>
                    <tr>{section.table.columns.map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {section.table.rows.map((row, i) => (
                      <tr key={i}>
                        {row.cells.map((cell, j) => (
                          <td key={j}>
                            {j === 0 && row.sourceUrl ? <a href={row.sourceUrl}>{cell}</a> : cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {section.steps ? (
              <ol className="ss-points">
                {section.steps.map((step) => (
                  <li key={step.title}><div><strong>{step.title}</strong><p>{renderCopy(step.body)}</p></div></li>
                ))}
              </ol>
            ) : null}
          </Section>
        ))}
        <Closing title="Convert this batch" action={<a className="btn btn-primary" href="#converter">Convert this batch</a>} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
