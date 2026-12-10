"use client";

// First-party analytics the owner's Studio reads. Measurement mode is
// aggregate: every event is an anonymous count. Nothing is kept in the
// browser (no cookie, no sessionStorage, no localStorage, no visit id).
// See owner-accounts.md, Events.
import { useEffect } from "react";
import { installShipsiteFunnel } from "@/lib/funnel";

type EventProps = Record<string, string | number | boolean>;

/** Production only when this deploy was built as production. A preview build,
 *  or a build that never named an environment, is never counted as the live site. */
export function siteEnvironment(): "production" | "preview" {
  const runtime = (window as unknown as { __shipsiteRuntime?: { environment?: string } }).__shipsiteRuntime?.environment;
  const named = runtime || process.env.NEXT_PUBLIC_BUILD_ENV;
  return named === "production" ? "production" : "preview";
}

let runtimeReady: Promise<void> | null = null;

/** Reads the lane the Worker is actually serving. The build also writes this
 *  file from NEXT_PUBLIC_BUILD_ENV; a missing file leaves that compile-time
 *  value, which is preview unless the production build set it. */
function loadRuntime(): Promise<void> {
  if (runtimeReady) return runtimeReady;
  runtimeReady = fetch("/__shipsite/runtime.json", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      if (data?.environment === "production" || data?.environment === "preview") {
        (window as unknown as { __shipsiteRuntime?: { environment: string } }).__shipsiteRuntime = { environment: data.environment };
      }
    })
    .catch(() => { /* the compile-time lane still applies */ });
  return runtimeReady;
}

function post(name: string, props: EventProps): void {
  try {
    const at = new Date().toISOString();
    const path = location.pathname;
    // Clarity: every event also lands in the owner's Clarity project, tagged
    // with the funnel step, so Studio can open the recordings of one step
    // (production only — a preview never measures). The calls stay literal so
    // the live scripts carry them.
    if (siteEnvironment() === "production") {
      const w = window as unknown as { clarity?: ((...args: unknown[]) => void) & { q?: unknown[] } };
      w.clarity?.("event", name);
      w.clarity?.("set", "funnel_step", name);
    }
    const body = JSON.stringify({
      name,
      path,
      at,
      props,
      environment: siteEnvironment(),
    });
    const list = ((window as unknown as { __shipsiteEvents?: unknown[] }).__shipsiteEvents ||= []);
    list.push({ name, path, at });
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/_site/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).then((r) => r.body?.cancel());
    }
  } catch { /* analytics never blocks the tool */ }
}

export function track(name: string, props: EventProps = {}): void {
  post(name, props);
}

/** A page view. entrance is true only when this navigation opens a visit:
 *  the referrer is empty or another host, and the page was not reloaded.
 *  Nothing is stored to decide it. */
export function trackPageView(): void {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  let referrerHost = "";
  try {
    referrerHost = document.referrer ? new URL(document.referrer).host : "";
  } catch { /* an unreadable referrer is not this host */ }
  const entrance = (referrerHost === "" || referrerHost !== location.host) && nav?.type !== "reload";
  post("page_view", { entrance });
}

/** One page view per mount, through the site's existing helper. The shared
 *  header mounts it, so every page reports once without a second pipeline. */
export function PageViewBeacon(): null {
  useEffect(() => {
    let cancelled = false;
    void loadRuntime().then(() => {
      if (cancelled) return;
      // The selling funnel's one delegate (paywall_shown, cta_click) installs
      // on this same mount: one install per page, no second pipeline.
      installShipsiteFunnel(track);
      trackPageView();
    });
    return () => { cancelled = true; };
  }, []);
  return null;
}
