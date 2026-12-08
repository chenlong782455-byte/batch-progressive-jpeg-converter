"use client";

// The owner's measurement, in one place. Shipsite keeps lib/site-config.json's
// analyticsTags current from the owner's settings, so an id change needs no
// code change here: every vendor bootstrap below reads its value from the
// config at run time. Tags are installed on the production build only — a
// preview (the default compile) never measures, per the noindex/preview rule.
import { useEffect } from "react";
import { siteConfig, isPreviewDeployment } from "../lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string } | null;
};

type MeasurementWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    const tags = (siteConfig as { analyticsTags?: AnalyticsTags } | null)?.analyticsTags;
    if (!tags) return;

    const w = window as MeasurementWindow;
    const addScript = (src: string) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      document.head.appendChild(script);
      return script;
    };

    // GA4: gtag.js with analyticsTags.ga4.
    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      addScript(`https://www.googletagmanager.com/gtag/js?id=${tags.ga4}`);
    }

    // Microsoft Clarity: its tag with analyticsTags.clarity.
    if (tags.clarity) {
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          (w.clarity!.q = w.clarity!.q || []).push(args);
        };
      addScript(`https://www.clarity.ms/tag/${tags.clarity}`);
    }

    // Google Tag Manager: dataLayer gtm.start, then the loader.
    if (tags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${tags.gtm}`);
    }

    // Cloudflare Web Analytics: the beacon with its token attribute.
    if (tags.cloudflare) {
      const beacon = addScript("https://static.cloudflareinsights.com/beacon.min.js");
      beacon.setAttribute("data-cf-beacon", JSON.stringify({ token: tags.cloudflare }));
    }

    // Plausible: the config's own src, never written, with data-domain.
    if (tags.plausible?.src) {
      const plausible = addScript(tags.plausible.src);
      if (tags.plausible.domain) plausible.setAttribute("data-domain", tags.plausible.domain);
    }
  }, []);

  return null;
}
