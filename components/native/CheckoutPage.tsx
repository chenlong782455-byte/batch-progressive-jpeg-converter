import type { NativeRouteProps } from "./registry";
import { PageShell, PageIntro, CopySections } from "./PageShell";

export function CheckoutPage({ content, config, route }: NativeRouteProps) {
  return (
    <PageShell config={config} path={route.path} width="prose">
      <PageIntro h1={content.h1} lede={content.heroText} ctas={content.ctas} />
      <CopySections sections={content.sections} />
      <p className="page-note">Coming soon. Nothing to buy today. Use the free check on the home page.</p>
    </PageShell>
  );
}
