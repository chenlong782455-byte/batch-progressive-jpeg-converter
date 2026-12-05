import type { NativeRouteProps } from "./registry";
import { PageShell, PageIntro, CopySections } from "./PageShell";

export function HowItChecksPage({ content, config, route }: NativeRouteProps) {
  return (
    <PageShell config={config} path={route.path} width="prose">
      <PageIntro h1={content.h1} lede={content.heroText} ctas={content.ctas} />
      <CopySections sections={content.sections} page={content} />
    </PageShell>
  );
}
