// First-party analytics the owner's Studio reads. Measurement mode is
// aggregate: every event is an anonymous count, nothing is stored in the browser.
// See owner-accounts.md, Events.
type EventProps = Record<string, string | number | boolean>;

function visitId(): string {
  const KEY = "shipsite_sid";
  const now = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || "null") as { id: string; at: number } | null;
    if (saved && /^[0-9a-f]{16}$/.test(saved.id) && now - saved.at < 30 * 60 * 1000) {
      sessionStorage.setItem(KEY, JSON.stringify({ id: saved.id, at: now }));
      return saved.id;
    }
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const id = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(KEY, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    return "";
  }
}

function post(name: string, props: EventProps): void {
  try {
    const sid = visitId();
    const body = JSON.stringify({
      name,
      path: location.pathname,
      at: new Date().toISOString(),
      sid,
      props,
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
