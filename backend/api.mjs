const COOKIE = "bpj_session";
const DAY = 86400;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function cookie(value, maxAge) {
  const secure = "Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
  return value ? `${COOKIE}=${value}; ${secure}` : `${COOKIE}=; ${secure}`;
}

export function sessionId(request) {
  const raw = request.headers.get("cookie") || "";
  const hit = raw.split(";").map((p) => p.trim()).find((p) => p.startsWith(COOKIE + "="));
  return hit ? decodeURIComponent(hit.slice(COOKIE.length + 1)) : "";
}

async function accountFor(env, request) {
  const id = sessionId(request);
  if (!id || !env.DB) return null;
  return env.DB.prepare(
    "SELECT a.id, a.email FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.id = ? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')"
  ).bind(id).first();
}

function origin(request, env) {
  return env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
}

function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signState(env, payload) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.GOOGLE_CLIENT_SECRET || "unsigned"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
  return body + "." + sig;
}

async function readState(env, token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.GOOGLE_CLIENT_SECRET || "unsigned"), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const raw = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify("HMAC", key, raw, new TextEncoder().encode(body));
  if (!ok) return null;
  const jsonText = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
  const data = JSON.parse(jsonText);
  if (!data.exp || data.exp < Date.now()) return null;
  return data;
}

const EVENTS_TABLE = "CREATE TABLE shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, props TEXT, occurred_at TEXT NOT NULL, sid TEXT, environment TEXT NOT NULL DEFAULT 'preview')";

/** Counts only. A file name, an image, or a credential never lands in the report. */
function anonymousProps(props) {
  if (!props || typeof props !== "object" || Array.isArray(props)) return {};
  const out = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "name" || key === "filename" || key === "file" || key === "path") continue;
    if (typeof value === "number" || typeof value === "boolean") out[key] = value;
    else if (typeof value === "string" && value.length <= 80 && !/[\\/]/.test(value)) out[key] = value;
  }
  return out;
}

async function ensureEventsTable(db) {
  const existing = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'shipsite_events'").first();
  if (!existing) {
    await db.prepare(EVENTS_TABLE).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS shipsite_events_occurred ON shipsite_events(occurred_at)").run();
    return;
  }
  const columns = await db.prepare("PRAGMA table_info(shipsite_events)").all();
  const names = new Set((columns.results || []).map((row) => String(row.name)));
  // The live table is the 0002 shape and only lacks environment. Adding the
  // column keeps the rows already stored. A table that is missing more than
  // that column is an older shape the insert cannot write; leave it for the
  // migration instead of dropping visitor data from the request path.
  if (names.has("id") && names.has("name") && names.has("occurred_at") && !names.has("environment")) {
    await db.prepare("ALTER TABLE shipsite_events ADD COLUMN environment TEXT NOT NULL DEFAULT 'preview'").run();
  }
}

const PLANS = {
  free: { id: "free", name: "Free", price_usd: 0, period: "none", images: "unlimited in the browser", workspace: false },
  workspace: { id: "workspace", name: "Workspace", price_usd: 4, period: "month", images: "unlimited in the browser", workspace: true, presets: 20, deliveries: true },
  "workspace-annual": { id: "workspace-annual", name: "Workspace", price_usd: 39, period: "year", images: "unlimited in the browser", workspace: true, presets: 20, deliveries: true },
};

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/api/_site/events" || path === "/api/events") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    let body = {};
    try { body = await request.json(); } catch { body = {}; }
    const events = Array.isArray(body.events) ? body.events : [body];
    const valid = events.filter((e) => e && /^[a-z][a-z0-9_]{1,39}$/.test(String(e.name || e.event || ""))).slice(0, 50);
    if (!env.DB) return json({ error: "events_unavailable" }, 503);
    // Studio reads environment as its own column (production | preview). A body
    // that omits it, or names anything else, is stored as preview so a preview
    // visit can never be counted as the production site. A missing table, or a
    // current table missing only this column, is completed here. An older shape
    // is left for the migration: the request path never drops stored rows.
    await ensureEventsTable(env.DB);
    const stmt = env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, environment) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const now = new Date().toISOString();
    await env.DB.batch(valid.map((e) => {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      const id = "evt_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const sid = /^[0-9a-f]{16}$/.test(String(e.sid || body.sid || "")) ? String(e.sid || body.sid) : "";
      const asked = e.environment === "production" || e.environment === "preview" ? e.environment : "preview";
      // The Worker, not the request body, decides the lane. A preview deploy
      // serving a production build still stores preview, so it is never counted
      // as the live site. Production stores production only when the page named it.
      const lane = env.SHIPSITE_ENVIRONMENT === "production" && asked === "production" ? "production" : "preview";
      return stmt.bind(id, String(e.name || e.event), String(e.path || "").slice(0, 200), JSON.stringify(anonymousProps(e.props)).slice(0, 2000), now, sid, lane);
    }));
    await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?").bind(new Date(Date.now() - 90 * 864e5).toISOString()).run();
    return json({ ok: true, stored: true });
  }
  if (path.startsWith("/api/auth/")) {
    return json({ error: "sign_in_not_connected", signed_in: false }, 503);
  }
  if (path === "/api/pay/plan") {
    return json({ plans: Object.values(PLANS), public_sales: false });
  }
  if (path.startsWith("/api/pay/")) {
    return json({ error: "payments_not_connected" }, 503);
  }
  if (path === "/api/workspace/presets") {
    const account = await accountFor(env, request);
    if (!account) return json({ error: "sign_in_required" }, 401);
    if (request.method === "GET") {
      const rows = await env.DB.prepare("SELECT id, name, settings_json, created_at FROM presets WHERE account_id = ? ORDER BY created_at DESC LIMIT 20").bind(account.id).all();
      return json({ presets: rows.results || [] });
    }
    if (request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body?.name || !body.settings) return json({ error: "invalid_preset" }, 400);
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM presets WHERE account_id = ?").bind(account.id).first();
      if ((count?.n || 0) >= 20) return json({ error: "preset_limit" }, 409);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO presets (id, account_id, name, settings_json) VALUES (?, ?, ?, ?)").bind(id, account.id, String(body.name).slice(0, 80), JSON.stringify(body.settings)).run();
      return json({ id }, 201);
    }
  }
  if (path === "/api/workspace/deliveries") {
    const account = await accountFor(env, request);
    if (!account) return json({ error: "sign_in_required" }, 401);
    if (request.method === "GET") {
      const rows = await env.DB.prepare("SELECT id, summary_json, file_count, verified_count, created_at FROM deliveries WHERE account_id = ? ORDER BY created_at DESC LIMIT 50").bind(account.id).all();
      return json({ deliveries: rows.results || [] });
    }
    if (request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.file_count !== "number") return json({ error: "invalid_delivery" }, 400);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO deliveries (id, account_id, request_id, summary_json, file_count, verified_count) VALUES (?, ?, ?, ?, ?, ?)").bind(
        id, account.id, body.request_id || null, JSON.stringify(body.summary || {}), body.file_count, body.verified_count || 0
      ).run();
      return json({ id }, 201);
    }
  }
  if (path === "/api/_site/contact" && request.method === "POST") {
    if (!env.DB) return json({ error: "contact_unavailable" }, 503);
    const body = await request.json().catch(() => null);
    const name = String(body?.name || "").slice(0, 120);
    const email = String(body?.email || "").slice(0, 200);
    const subject = String(body?.subject || "").slice(0, 200);
    const message = String(body?.message || "").slice(0, 4000);
    if (!email.includes("@") || message.trim().length < 2) return json({ error: "invalid_message" }, 400);
    // The page the visitor sent the form from: the POST body may carry it,
    // otherwise the Referer's path (a cross-origin referer is kept but its
    // origin is dropped with the parse). Same id shape as shipsite_events.
    let pagePath = String(body?.path || "");
    if (!pagePath) {
      try { pagePath = new URL(request.headers.get("referer") || "").pathname; } catch { pagePath = ""; }
    }
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const id = "msg_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    const payload = JSON.stringify({ name, email, subject, message });
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, email, message, path, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(id, email, message, pagePath.slice(0, 200), payload, new Date().toISOString()).run();
    return json({ stored: true });
  }
  return null;
}


