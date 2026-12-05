import type { ReactNode } from "react";
import type { SiteConfig } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { renderCopy } from "@/lib/copy";
import { Container, Section, Points, Cards } from "@/components/Layout";

type Cta = { label: string; href: string; primary?: boolean; action?: string; product?: string };

export function mdLinks(text: string): ReactNode[] {
  return renderCopy(text) as ReactNode[];
}

export function PageShell({ config, children, width = "wide", path = "/" }: { config: SiteConfig; children: ReactNode; width?: "wide" | "prose"; path?: string }) {
  return (
    <>
      <SiteHeader config={config} currentPath={path} />
      <main id="content" className={width === "prose" ? "page page-prose" : "page"}>
        <Container>{children}</Container>
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export function PageIntro({ h1, lede, ctas }: { h1: string; lede?: string | null; ctas?: Cta[] | null }) {
  return (
    <header className="page-intro">
      <h1>{h1}</h1>
      {lede ? <p className="lede">{mdLinks(lede)}</p> : null}
      {ctas?.length ? (
        <p className="cta-row">
          {ctas.map((cta) => (
            <a key={cta.label} className={cta.primary ? "btn btn-primary" : "text-link"} href={cta.href}>{cta.label}</a>
          ))}
        </p>
      ) : null}
    </header>
  );
}

export function CopySections({ sections, page }: { sections?: PageSection[] | null; page?: PageContent }) {
  const updated = page?.lastUpdated;
  return (
    <>
      {updated ? <p className="updated">Last updated <time dateTime={updated}>{updated}</time></p> : null}
      {(sections ?? []).map((section) => (
        <Section key={section.id} id={section.id} title={section.title}>
          {section.body ? <p>{mdLinks(section.body)}</p> : null}
          {section.steps?.length ? (
            <ol className="steps">
              {section.steps.map((step) => (
                <li key={step.title}><strong>{step.title}</strong> {mdLinks(step.body || "")}</li>
              ))}
            </ol>
          ) : null}
          {section.items?.length ? (
            section.items.length > 2 ? (
              <Cards>
                {section.items.map((item) => (
                  <article className="card" key={item.title}>
                    <h3>{item.title}</h3>
                    <p>{mdLinks(item.body || "")}</p>
                  </article>
                ))}
              </Cards>
            ) : (
              <Points items={section.items.map((item) => ({ title: item.title, text: mdLinks(item.body || "") }))} />
            )
          ) : null}
          {section.table ? (
            <div className="table-wrap">
              <table>
                <caption>{section.table.caption}</caption>
                <thead>
                  <tr>{section.table.columns.map((col) => <th key={col} scope="col">{col}</th>)}</tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, i) => (
                    <tr key={i}>{row.cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
                  ))}
                </tbody>
              </table>

            </div>
          ) : null}
        </Section>
      ))}
      {page?.faq?.length ? (
        <Section id="faq" title="Questions">
          <div className="faq">
            {page.faq.map((item) => (
              <details key={item.question}>
                <summary>{item.question}</summary>
                <p>{mdLinks(item.answer)}</p>
              </details>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

export function FaqBlock({ faq }: { faq?: { question: string; answer: string }[] | null }) {
  if (!faq?.length) return null;
  return (
    <Section id="faq" title="Questions">
      <div className="faq">
        {faq.map((item) => (
          <details key={item.question}>
            <summary>{item.question}</summary>
            <p>{mdLinks(item.answer)}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
