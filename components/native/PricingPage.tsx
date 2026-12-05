import type { NativeRouteProps } from "./registry";
import { PageShell, PageIntro, CopySections, FaqBlock } from "./PageShell";

export function PricingPage({ content, config, route }: NativeRouteProps) {
  return (
    <PageShell config={config} path={route.path}>
      <PageIntro h1={content.h1} lede={content.heroText} />
      <section className="price-grid" aria-label="Plans">
        <div className="price-card">
          <h2>Free</h2>
          <p className="price">$0</p>
          <a className="text-link" href="/">Run the check</a>
        </div>
        <div className="price-card price-card-lead" data-shipsite-plan="workspace">
          <h2>Workspace</h2>
          <p className="price">$4<span>/mo</span></p>
          <p className="coming">Coming soon. Nothing to buy today.</p>
        </div>
      </section>
      <CopySections sections={content.sections} />
      <FaqBlock faq={content.faq} />
    </PageShell>
  );
}
