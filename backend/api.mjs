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

// Entitlements per tier, straight from the pricing contract (pricing.md): the
// free plan saves nothing; Workspace keeps 10 saved settings and 100 new
// delivery records a month. /api/pay/plan reports these per tier, so a page's
// numbers are the numbers this Worker enforces.
const PLANS = {
  free: { id: "free", name: "Free", price_usd: 0, period: "none", images: "on-device conversion, no sign-in", workspace: false, save_presets: 0, new_delivery_records_per_month: 0 },
  workspace: { id: "workspace", name: "Workspace", price_usd: 4, period: "month", images: "on-device conversion, no sign-in", workspace: true, save_presets: 10, new_delivery_records_per_month: 100 },
  "workspace-annual": { id: "workspace-annual", name: "Workspace", price_usd: 39, period: "year", images: "on-device conversion, no sign-in", workspace: true, save_presets: 10, new_delivery_records_per_month: 100 },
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
    // The funnel's money events are the Worker's own writes (owner-accounts.md,
    // "Events"): a page that posts one is refused with 400 and nothing is
    // stored, so a visitor can never fabricate a purchase.
    if (events.some((e) => e && /^(?:purchase|refund|checkout_started|checkout_completed)$/.test(String(e.name || e.event || "")))) {
      return json({ error: "event_not_writable" }, 400);
    }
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
  if (path === "/api/_site/stats" && request.method === "GET") {
    // The trust line's real numbers: batches converted and images verified in
    // the last 7 days, counted from this site's own event store in the lane
    // this Worker serves. Aggregates only — no identifier, path or file name
    // leaves the store.
    if (!env.DB) return json({ error: "stats_unavailable" }, 503);
    await ensureEventsTable(env.DB);
    const lane = env.SHIPSITE_ENVIRONMENT === "production" ? "production" : "preview";
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const rows = await env.DB.prepare(
      "SELECT props FROM shipsite_events WHERE name = 'result' AND environment = ? AND occurred_at >= ? LIMIT 5000"
    ).bind(lane, since).all();
    let images7d = 0;
    for (const row of rows.results || []) {
      try { images7d += Math.max(0, Number(JSON.parse(String(row.props || "{}")).ok) || 0); } catch { /* a row without readable props still marks a real job */ }
    }
    return json({ batches7d: (rows.results || []).length, images7d, since, lane });
  }
  if (path.startsWith("/api/auth/")) {
    return json({ error: "sign_in_not_connected", signed_in: false }, 503);
  }
  if (path === "/api/pay/plan") {
    return json({ plans: Object.values(PLANS), public_sales: false });
  }
  if (path === "/api/pay/status") {
    const lane = paymentLane(env);
    return json({ keysBound: Boolean(lane.secretKey), mode: lane.mode });
  }
  if (path === "/api/pay/checkout" && request.method === "POST") {
    return chargeCheckout(request, env);
  }
  if (path === "/api/pay/webhook" && request.method === "POST") {
    return payWebhook(request, env);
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
      // The free plan saves nothing; only a Workspace account saves, and it
      // holds the contract's 10 saved settings.
      const plan = PLANS[account.tier] || PLANS.free;
      if (!plan.workspace) return json({ error: "workspace_required" }, 403);
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM presets WHERE account_id = ?").bind(account.id).first();
      if ((count?.n || 0) >= plan.save_presets) return json({ error: "preset_limit" }, 409);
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
      // A Workspace account writes at most the contract's 100 new delivery
      // records a month; the free plan writes none.
      const plan = PLANS[account.tier] || PLANS.free;
      if (!plan.workspace) return json({ error: "workspace_required" }, 403);
      const monthStart = new Date();
      monthStart.setUTCMonth(monthStart.getUTCMonth(), 1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM deliveries WHERE account_id = ? AND created_at >= ?").bind(account.id, monthStart.toISOString()).first();
      if ((used?.n || 0) >= plan.new_delivery_records_per_month) return json({ error: "delivery_limit" }, 409);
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

// --- Payments --------------------------------------------------------------
// The pricing contract has public sales paused for this launch (free-first):
// plans are shown as coming soon and nobody can buy, so charging routes answer
// 503 payments_not_connected and no checkout session is ever created. The
// Stripe wiring below is the path this site takes the moment the owner opens
// sales, written so the funnel stays traceable from the first sale: the
// checkout puts the visit's id in the provider's metadata (shipsite_sid) and
// the webhook writes the purchase with that metadata as its sid.
const PUBLIC_SALES_OPEN = false;

function paymentLane(env) {
  // The lane follows the environment this Worker runs in, never the keys it
  // happens to find: the preview charges with the test keys and never falls
  // back to the live ones; production charges with the live keys only.
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const secretKey = production ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  const mode = /^(?:sk|rk)_live_/.test(String(secretKey || "")) ? "live" : "test";
  return { production, secretKey, mode, keysBound: Boolean(secretKey) };
}

async function chargeCheckout(request, env) {
  const lane = paymentLane(env);
  if (!PUBLIC_SALES_OPEN || !lane.keysBound) {
    return json({ error: "payments_not_connected" }, 503);
  }
  const body = await request.json().catch(() => null);
  const sid = /^[0-9a-f]{16}$/.test(String(body?.sid || "")) ? String(body.sid) : "";
  const tier = body?.tier === "workspace" || body?.tier === "workspace-annual" ? String(body.tier) : "";
  const priceId = tier === "workspace-annual" ? env.PAYMENT_PRICE_WORKSPACE_ANNUAL : tier === "workspace" ? env.PAYMENT_PRICE_WORKSPACE : "";
  if (!sid) return json({ error: "visit_id_required" }, 400);
  if (!tier || !priceId) return json({ error: "plan_not_chargeable" }, 503);
  // Stripe Checkout (the plan's provider): the visit's id rides in the session
  // and the subscription's metadata as shipsite_sid, so the webhook can write
  // the purchase with it.
  const params = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    success_url: `${origin(request, env)}/checkout/?sid=${sid}`,
    cancel_url: `${origin(request, env)}/pricing/`,
    client_reference_id: sid,
    "metadata[shipsite_sid]": sid,
    "metadata[shipsite_tier_id]": tier,
    "subscription_data[metadata][shipsite_sid]": sid,
    "subscription_data[metadata][shipsite_tier_id]": tier,
  });
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${lane.secretKey}`, "content-type": "application/x-www-form-urlencoded" },
    body: params,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) return json({ error: "checkout_failed" }, 502);
  // The provider's checkout exists, so the visit has left for it: the Worker
  // writes checkout_started itself, with the plan and the visit's id.
  await ensureEventsTable(env.DB);
  await env.DB.batch([funnelEvent(env, "checkout_started", { plan: tier }, sid)]);
  return json({ url: data.url });
}

async function stripeSignatureOk(raw, header, secret) {
  const parts = String(header || "").split(",").map((pair) => pair.trim().split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const v1 = parts.find((p) => p[0] === "v1")?.[1];
  if (!t || !v1) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === v1;
}

// A funnel event only the Worker writes (owner-accounts.md, "Events"): the id
// is evs_ + 16 hex, the props carry the plan and the amount, and the visit's
// id rides in sid so a purchase meets the visit that made it.
function funnelEvent(env, name, props, sid) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const id = "evs_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return env.DB.prepare(
    "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid, environment) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    id, name, "/checkout/", JSON.stringify(props).slice(0, 2000), new Date().toISOString(),
    /^[0-9a-f]{16}$/.test(String(sid || "")) ? String(sid) : "",
    env.SHIPSITE_ENVIRONMENT === "production" ? "production" : "preview"
  );
}

async function payWebhook(request, env) {
  const lane = paymentLane(env);
  const secret = lane.production ? env.PAYMENT_WEBHOOK_SECRET : env.PAYMENT_TEST_WEBHOOK_SECRET;
  // No webhook is registered while public sales are paused, so no signing
  // secret is bound and nothing can arrive; until then the route stays shut.
  if (!secret) return json({ error: "webhook_not_configured" }, 503);
  const raw = await request.text();
  if (!(await stripeSignatureOk(raw, request.headers.get("stripe-signature"), secret))) {
    return json({ error: "invalid_signature" }, 400);
  }
  let event = null;
  try { event = JSON.parse(raw); } catch { event = null; }
  if (!event?.type || !env.DB) return json({ error: "invalid_event" }, 400);
  // The purchase keeps the visit's id: metadata.shipsite_sid is written as the
  // row's sid, so the funnel reads end to end (visit -> checkout -> paying
  // Workspace).
  await ensureEventsTable(env.DB);
  if (event.type === "checkout.session.completed") {
    const session = event.data?.object || {};
    const providerSub = String(session.subscription || "");
    // The visit's id is read back from the order's metadata right where the
    // purchase is written: the checkout put it there as shipsite_sid (and in
    // the session's client_reference_id), so the paying visit stays traceable.
    const sid = /^[0-9a-f]{16}$/.test(String(session.metadata?.shipsite_sid || "")) ? String(session.metadata.shipsite_sid) : String(session.client_reference_id || "").slice(0, 64);
    const tier = String(session.metadata?.shipsite_tier_id || "workspace").slice(0, 40);
    const amountUsd = session.currency && session.currency !== "usd" ? null : Math.round(Number(session.amount_total || 0)) / 100;
    if (providerSub) {
      await env.DB.prepare(
        "INSERT INTO subscriptions (id, tier_id, status, provider_customer, provider_subscription, sid) VALUES (?, ?, 'active', ?, ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET status = 'active', tier_id = excluded.tier_id, provider_customer = excluded.provider_customer, sid = excluded.sid"
      ).bind(
        providerSub.slice(0, 120),
        tier,
        String(session.customer || "").slice(0, 120),
        providerSub.slice(0, 120),
        sid
      ).run();
    }
    // The plan is granted, so the funnel's money events are written here, by
    // the Worker, with that visit's id (owner-accounts.md, "Events").
    const props = { plan: tier, amount_usd: amountUsd, test: lane.mode === "test" };
    await env.DB.batch([
      funnelEvent(env, "checkout_completed", props, sid),
      funnelEvent(env, "purchase", props, sid),
    ]);
  } else if (event.type === "charge.refunded") {
    const charge = event.data?.object || {};
    const sid = /^[0-9a-f]{16}$/.test(String(charge.metadata?.shipsite_sid || "")) ? String(charge.metadata.shipsite_sid) : "";
    await env.DB.batch([
      funnelEvent(env, "refund", { amount_usd: Math.round(Number(charge.amount_refunded || 0)) / 100, test: lane.mode === "test" }, sid),
    ]);
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const sub = event.data?.object || {};
    const status = event.type === "customer.subscription.deleted" ? "canceled" : String(sub.status || "past_due");
    const periodEnd = sub.current_period_end ? new Date(Number(sub.current_period_end) * 1000).toISOString() : null;
    await env.DB.prepare(
      "UPDATE subscriptions SET status = ?, current_period_end = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE provider_subscription = ?"
    ).bind(status.slice(0, 40), periodEnd, String(sub.id || "").slice(0, 120)).run();
  }
  return json({ received: true });
}


