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

const PRICE = { workspace: "price_monthly", "workspace-annual": "price_yearly" };

async function startCheckout(request, env) {
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const tier = String(body.tier || body.plan || "");
  const sid = /^[0-9a-f]{16}$/.test(String(body.sid || "")) ? String(body.sid) : "";
  const plan = PLANS[tier];
  if (!plan || plan.price_usd === 0) return json({ error: "unknown_plan" }, 400);
  const key = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
  if (!key) return json({ error: "payments_not_connected" }, 503);
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", origin(request, env) + "/checkout/?result=paid");
  form.set("cancel_url", origin(request, env) + "/pricing/");
  form.set("line_items[0][price]", PRICE[tier] || tier);
  form.set("line_items[0][quantity]", "1");
  form.set("metadata[shipsite_sid]", sid);
  form.set("metadata[shipsite_tier]", tier);
  form.set("subscription_data[metadata][shipsite_sid]", sid);
  form.set("subscription_data[metadata][shipsite_tier]", tier);
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const data = await res.json();
  if (!res.ok) return json({ error: "checkout_failed" }, 502);
  return json({ url: data.url, sid });
}

async function stripeWebhook(request, env) {
  const raw = await request.text();
  const secret = env.PAYMENT_WEBHOOK_SECRET || "";
  if (secret) {
    const ok = await verifyStripe(secret, request.headers.get("stripe-signature") || "", raw);
    if (!ok) return json({ error: "bad_signature" }, 400);
  }
  let event = {};
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_body" }, 400); }
  const obj = event.data && event.data.object ? event.data.object : {};
  const meta = obj.metadata || {};
  const sid = /^[0-9a-f]{16}$/.test(String(meta.shipsite_sid || "")) ? String(meta.shipsite_sid) : "";
  const tier = String(meta.shipsite_tier || "");
  const name = event.type === "checkout.session.completed" ? "purchase" : event.type === "charge.refunded" ? "refund" : "";
  if (name && env.DB) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const id = "evt_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    const amount = typeof obj.amount_total === "number" ? obj.amount_total / 100 : 0;
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)").bind(
      id, name, "/checkout/", JSON.stringify({ tier, amount_usd: amount, provider_event: String(event.id || "") }).slice(0, 2000), new Date().toISOString(), sid
    ).run();
  }
  return json({ received: true });
}

async function verifyStripe(secret, header, raw) {
  const parts = Object.fromEntries(String(header).split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(parts.t + "." + raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === parts.v1;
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
    const stmt = env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)");
    const now = new Date().toISOString();
    await env.DB.batch(valid.map((e) => {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      const id = "evt_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      const sid = /^[0-9a-f]{16}$/.test(String(e.sid || "")) ? String(e.sid) : "";
      return stmt.bind(id, String(e.name || e.event), String(e.path || "").slice(0, 200), JSON.stringify(e.props || {}).slice(0, 2000), now, sid);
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
  if (path === "/api/pay/checkout" && request.method === "POST") {
    return startCheckout(request, env);
  }
  if (path === "/api/pay/webhook" && request.method === "POST") {
    return stripeWebhook(request, env);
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
    const email = String(body?.email || "").slice(0, 200);
    const message = String(body?.message || "").slice(0, 4000);
    if (!email.includes("@") || message.trim().length < 2) return json({ error: "invalid_message" }, 400);
    await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, email, message) VALUES (?, ?, ?)").bind(crypto.randomUUID(), email, message).run();
    return json({ stored: true });
  }
  if (path === "/api/_site/events" && request.method === "POST") return json({ ok: true });
  return null;
}

async function verifyStripe(raw, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  if (!parts.t || !parts.v1) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(parts.t + "." + raw)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === parts.v1;
}
