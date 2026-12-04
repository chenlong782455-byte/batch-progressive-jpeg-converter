// First-party analytics the owner's Studio reads. Measurement mode is
// aggregate: every event is an anonymous count, nothing is stored in the browser.
// See owner-accounts.md, Events.
type EventProps = Record<string, string | number | boolean>;

const SID_KEY = "shipsite_sid";
const SID_AT_KEY = "shipsite_sid_at";
const LANDING_KEY = "shipsite_landing";
const IDLE_MS = 30 * 60 * 1000;

function visitSid(): string {
  const now = Date.now();
  let sid = "";
  try {
    sid = sessionStorage.getItem(SID_KEY) || "";
    const at = Number(sessionStorage.getItem(SID_AT_KEY) || "0");
    if (!/^[0-9a-f]{16}$/.test(sid) || !at || now - at > IDLE_MS) {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      sid = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      sessionStorage.setItem(SID_KEY, sid);
      if (!sessionStorage.getItem(LANDING_KEY)) sessionStorage.setItem(LANDING_KEY, location.pathname);
    }
    sessionStorage.setItem(SID_AT_KEY, String(now));
  } catch {
    if (!/^[0-9a-f]{16}$/.test(sid)) sid = "0000000000000000";
  }
  return sid;
}

function post(name: string, props: EventProps): void {
  try {
    const body = JSON.stringify({
      name,
      path: location.pathname,
      at: new Date().toISOString(),
      props,
      sid: visitSid(),
    });
    const list = ((window as unknown as { __shipsiteEvents?: unknown[] }).__shipsiteEvents ||= []);
    list.push({ name, path: location.pathname, at: new Date().toISOString() });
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

export function trackPageView(): void {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const referrerHost = document.referrer ? new URL(document.referrer).host : "";
  const entrance = (referrerHost === "" || referrerHost !== location.host) && nav?.type !== "reload";
  post("page_view", { entrance });
}
