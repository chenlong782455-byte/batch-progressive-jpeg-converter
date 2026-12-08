"use client";

// First-party analytics the owner's Studio reads. Measurement mode is
// aggregate: every event is an anonymous count. Nothing is kept in the
// browser (no cookie, no sessionStorage, no localStorage, no visit id).
// See owner-accounts.md, Events.
import { useEffect } from "react";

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

// ---- Selling-funnel events (owner-accounts.md, Events) ----
// The same pipeline and the same environment column as the page view, so the
// funnel counts like visits do: signed-out, desktop and phone, every live
// locale. The money events (purchase, refund, checkout_started,
// checkout_completed) are the Worker's own writes — the events route refuses
// a page that posts one — so checkout_started is recorded by the
// /api/pay/checkout route itself when payments connect. The site launches
// free-first and has no checkout route yet, so nothing posts it here.

/** The visitor starts a conversion run. */
export function trackToolStart(props: EventProps = {}): void {
  post("tool_start", props);
}

/** A conversion finished with output the visitor can take away. */
export function trackResult(props: EventProps = {}): void {
  post("result", props);
}

/** A paid offer or the pricing itself became visible. */
export function trackPriceView(props: EventProps = {}): void {
  post("price_view", props);
}

// ---- The selling funnel's delegate (owner-accounts.md, copied exactly) ----
// Reports paywall_shown when a data-shipsite-paywall card actually renders and
// cta_click when its data-shipsite-cta button is clicked, and decorates
// same-origin checkout links with the funnel tags. Installed once per page,
// beside the page view.

type FunnelState = { version: string; ref: string; events: { name: string; props: unknown; at: string }[] };

export function installShipsiteFunnel(track: (name: string, props: EventProps) => void): FunnelState | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const host = window as unknown as { __shipsiteFunnel?: FunnelState };
  if (host.__shipsiteFunnel) return host.__shipsiteFunnel;
  var MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
  var TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  var VARIANT = /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  var ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  var state: FunnelState = { version: "selling-funnel.v1", ref: ref, events: [] };
  host.__shipsiteFunnel = state;
  function own(el: Element): Record<string, string> {
    var out: Record<string, string> = {};
    var moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    var offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    var variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    return out;
  }
  function tagsOf(el: Element): Record<string, string> {
    var out = own(el);
    var wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) { var w = own(wall); for (var key in w) if (!(key in out)) out[key] = w[key]; }
    return out;
  }
  function report(name: string, props: Record<string, string>): void {
    var body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try { track(name, body); } catch { /* the funnel never blocks the page */ }
  }
  function decorate(a: Element): void {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      var url = new URL(a.getAttribute("href") as string, location.href);
      if (url.origin !== location.origin) return;
      var t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", t.offer_id);
      if (t.variant) url.searchParams.set("variant", t.variant);
      if (t.moment) url.searchParams.set("moment", t.moment);
      var next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch { /* a malformed href stays as it is */ }
  }
  function shown(el: Element): boolean {
    if (el.closest("[hidden]") || el.closest("[aria-hidden=true]")) return false;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  var showing = new WeakSet<Element>();
  function scan(): void {
    document.querySelectorAll("[data-shipsite-paywall]").forEach(function (el) {
      var now = shown(el);
      if (now && !showing.has(el)) { showing.add(el); report("paywall_shown", tagsOf(el)); }
      else if (!now && showing.has(el)) showing.delete(el);
    });
    document.querySelectorAll("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener("click", function (event) {
    var target = event.target as Element | null;
    var el = target && target.closest ? target.closest("[data-shipsite-cta]") : null;
    if (!el) return;
    var a = el.closest("a[href]");
    if (a) decorate(a);
    report("cta_click", tagsOf(el));
  }, true);
  var pending = false;
  function later(): void {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; scan(); });
  }
  new MutationObserver(later).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style", "open", "data-state", "aria-hidden"] });
  // A card that fades or grows in becomes visible after its last mutation: read it again when the motion ends.
  document.addEventListener("transitionend", later, true);
  document.addEventListener("animationend", later, true);
  window.addEventListener("load", later);
  scan();
  return state;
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
      if (!cancelled) {
        trackPageView();
        installShipsiteFunnel(track);
      }
    });
    return () => { cancelled = true; };
  }, []);
  return null;
}
