"use client";

// The selling funnel's one delegate (selling-funnel.v1), copied unchanged from
// owner-accounts.md — its moment list and its checks are the ones QA judges
// with: it reports paywall_shown and cta_click with {moment, offer_id, variant,
// ref} from the data-shipsite marks, and puts ?sfr=<ref>&offer=…&variant=…&
// moment=… on every same-origin data-shipsite-cta link. The ref is 16 random
// hex characters made per page load and kept in memory only. Install it once,
// beside the event helper (lib/events.ts PageViewBeacon): installShipsiteFunnel(track).

type TrackFn = (name: string, props?: Record<string, string | number | boolean>) => void;

type FunnelState = {
  version: string;
  ref: string;
  events: { name: string; props: Record<string, unknown>; at: string }[];
};

export function installShipsiteFunnel(track: TrackFn): FunnelState | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const host = window as typeof window & { __shipsiteFunnel?: FunnelState };
  if (host.__shipsiteFunnel) return host.__shipsiteFunnel;
  const MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
  const TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  const VARIANT = /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  const ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  const state: FunnelState = { version: "selling-funnel.v1", ref: ref, events: [] };
  host.__shipsiteFunnel = state;
  function own(el: Element) {
    const out: Record<string, string> = {};
    const moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    const offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    const variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    return out;
  }
  function tagsOf(el: Element) {
    const out = own(el);
    const wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) { const w = own(wall); for (const key in w) if (!(key in out)) out[key] = w[key]; }
    return out;
  }
  function report(name: string, props: Record<string, string>) {
    const body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try { track(name, body); } catch (e) {}
  }
  function decorate(a: Element) {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      const url = new URL(a.getAttribute("href") as string, location.href);
      if (url.origin !== location.origin) return;
      const t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", t.offer_id);
      if (t.variant) url.searchParams.set("variant", t.variant);
      if (t.moment) url.searchParams.set("moment", t.moment);
      const next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch (e) {}
  }
  function shown(el: Element) {
    if (el.closest("[hidden]") || el.closest('[aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  const showing = new WeakSet<Element>();
  function scan() {
    document.querySelectorAll<HTMLElement>("[data-shipsite-paywall]").forEach(function (el) {
      const now = shown(el);
      if (now && !showing.has(el)) { showing.add(el); report("paywall_shown", tagsOf(el)); }
      else if (!now && showing.has(el)) showing.delete(el);
    });
    document.querySelectorAll<Element>("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener("click", function (event) {
    const target = event.target as Element | null;
    const el = target && target.closest ? target.closest("[data-shipsite-cta]") : null;
    if (!el) return;
    const a = el.closest("a[href]");
    if (a) decorate(a);
    report("cta_click", tagsOf(el));
  }, true);
  let pending = false;
  function later() {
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
