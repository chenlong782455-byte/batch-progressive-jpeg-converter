import type { NativeRouteProps } from "./registry";
import { PageShell, PageIntro, CopySections } from "./PageShell";

export function CheckoutPage({ content, config, route }: NativeRouteProps) {
  return (
    <PageShell config={config} path={route.path} width="prose">
      <PageIntro h1={content.h1} lede={content.heroText} ctas={content.ctas} />
      <CopySections sections={content.sections} />
      <p className="cta-row">
        <a className="btn btn-primary" href="/api/pay/checkout?plan=workspace" data-shipsite-checkout data-product="workspace">Pay $4 a month</a>
        <a className="text-link" href="/api/pay/checkout?plan=workspace-yearly" data-shipsite-checkout data-product="workspace-yearly">Pay $39 for the year</a>
      </p>
    </PageShell>
  );
}
