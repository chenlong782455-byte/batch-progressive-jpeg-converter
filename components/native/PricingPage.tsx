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
          <p>For a one-off check. Pictures stay in this browser.</p>
          <a className="text-link" href="/">Run the check</a>
        </div>
        <div className="price-card price-card-lead" data-shipsite-plan="workspace">
          <h2>Workspace</h2>
          <p className="price">$4<span>/mo</span></p>
          <p>For one person who repeats the check. Or $3.25/mo, billed $39 yearly, save 19%.</p>
          <a className="btn btn-primary" href="/api/pay/checkout?plan=workspace" data-shipsite-checkout data-product="workspace">Get Workspace</a>
          <a className="btn" href="/api/pay/checkout?plan=workspace-yearly" data-shipsite-checkout data-product="workspace-yearly">Get Workspace for the year, $39</a>
        </div>
      </section>
      <CopySections sections={content.sections} />
      <FaqBlock faq={content.faq} />
    </PageShell>
  );
}
