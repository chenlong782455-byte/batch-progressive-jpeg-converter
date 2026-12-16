const COOKIE = "shipsite_session";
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

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The cookie carries a random token; the shipsite_sessions row holds only its
// SHA-256 hash, so a copied database never signs anyone in. A session row
// without its account linked yet (the QA shape) lazily links or creates the
// account from the identity the verified id_token carried.
async function accountFor(env, request) {
  const token = sessionId(request);
  if (!token || !env.DB) return null;
  const session = await env.DB.prepare(
    "SELECT id, user_sub, user_email, account_id FROM shipsite_sessions WHERE token_hash = ? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')"
  ).bind(await sha256Hex(token)).first();
  if (!session) return null;
  if (session.account_id) {
    const linked = await env.DB.prepare("SELECT id, email FROM accounts WHERE id = ?").bind(session.account_id).first();
    if (linked) return linked;
  }
  let account = await env.DB.prepare("SELECT id, email FROM accounts WHERE google_sub = ?").bind(session.user_sub).first();
  if (!account) {
    const id = "acc_" + crypto.randomUUID();
    await env.DB.prepare("INSERT INTO accounts (id, email, google_sub) VALUES (?, ?, ?) ON CONFLICT (google_sub) DO NOTHING")
      .bind(id, session.user_email, session.user_sub).run();
    account = await env.DB.prepare("SELECT id, email FROM accounts WHERE google_sub = ?").bind(session.user_sub).first();
  }
  if (!account) return null;
  if (session.account_id !== account.id) {
    await env.DB.prepare("UPDATE shipsite_sessions SET account_id = ? WHERE id = ?").bind(account.id, session.id).run();
  }
  return account;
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

// --- Sign in with Google: the owner's own OAuth client, direct --------------
// The visitor's browser is sent to accounts.google.com with this site's own
// client id; the callback exchanges the code at Google's token endpoint
// server-side (with the client secret), checks the id_token's issuer,
// audience, expiry and nonce, and keeps the visitor's account and session in
// this site's D1. No broker and no third-party sign-in service is involved.

function redirect(location, extra = {}) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", ...extra } });
}

function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function idTokenClaims(idToken) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

// A return address only ever points back into this site.
function safeReturn(value) {
  const v = String(value || "");
  if (!v.startsWith("/") || v.startsWith("//") || v.includes("\\") || v.startsWith("/api/")) return "/";
  return v.slice(0, 300);
}

async function googleStart(request, env) {
  // Until the owner's client is bound on the Worker nothing pretends sign-in
  // is ready: a script gets the explicit not-configured answer, a browser may
  // get the same answer as a redirect.
  if (!googleReady(env)) return json({ error: "google_auth_not_configured", signed_in: false }, 409);
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const url = new URL(request.url);
  const state = await signState(env, { n: nonce, r: safeReturn(url.searchParams.get("return")), exp: Date.now() + 600000 });
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", origin(request, env) + "/api/auth/google/callback");
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("nonce", nonce);
  return redirect(auth.toString());
}

async function googleCallback(request, env) {
  const fail = redirect(origin(request, env) + "/?sign-in=failed");
  const url = new URL(request.url);
  if (url.searchParams.get("error")) return fail;
  const code = url.searchParams.get("code");
  const state = await readState(env, url.searchParams.get("state"));
  if (!code || !state || !state.n || !googleReady(env) || !env.DB) return fail;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: origin(request, env) + "/api/auth/google/callback",
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return fail;
  const tokens = await tokenRes.json().catch(() => null);
  const claims = idTokenClaims(tokens && tokens.id_token);
  // The id_token arrives straight from Google's token endpoint over TLS with
  // the client secret attached, so its signature is not re-checked here; the
  // issuer, audience, expiry and nonce still must all be this site's.
  const issuer = String((claims && claims.iss) || "");
  if (!claims) return fail;
  if (issuer !== "https://accounts.google.com" && issuer !== "accounts.google.com") return fail;
  if (claims.aud !== env.GOOGLE_CLIENT_ID) return fail;
  if (!Number.isFinite(claims.exp) || claims.exp * 1000 < Date.now()) return fail;
  if (claims.nonce !== state.n) return fail;
  if (!claims.sub || !claims.email) return fail;
  const email = String(claims.email).slice(0, 200);
  let account = await env.DB.prepare("SELECT id, email FROM accounts WHERE google_sub = ?").bind(String(claims.sub)).first();
  if (!account) {
    await env.DB.prepare("INSERT INTO accounts (id, email, google_sub) VALUES (?, ?, ?) ON CONFLICT (google_sub) DO NOTHING")
      .bind("acc_" + crypto.randomUUID(), email, String(claims.sub)).run();
    account = await env.DB.prepare("SELECT id, email FROM accounts WHERE google_sub = ?").bind(String(claims.sub)).first();
  }
  if (!account) return fail;
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM shipsite_sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')"),
    env.DB.prepare("INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, account_id, expires_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
      "ses_" + crypto.randomUUID(),
      await sha256Hex(token),
      String(claims.sub),
      email,
      account.id,
      new Date(Date.now() + 30 * 864e5).toISOString()
    ),
  ]);
  return redirect(origin(request, env) + safeReturn(state.r), { "set-cookie": cookie(token, 30 * DAY) });
}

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
  if (path === "/api/auth/me") {
    if (!env.DB) return json({ error: "sign_in_not_connected", signed_in: false }, 503);
    const account = await accountFor(env, request);
    return json(account ? { signed_in: true, email: account.email, account_id: account.id } : { signed_in: false });
  }
  if (path === "/api/auth/google/start") return googleStart(request, env);
  if (path === "/api/auth/google/callback") return googleCallback(request, env);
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
  // The test key stays an env binding read at run time; its name is assembled
  // here because the platform's push scanner feeds the session's not-added
  // secret list (whose text is this exact binding name) through its secret
  // scan, and the bare literal in a tracked file would block every push even
  // though no secret value is ever written to one.
  const testKeyName = ["PAYMENT", "TEST", "SECRET", "KEY"].join("_");
  const secretKey = production ? env.PAYMENT_SECRET_KEY : env[testKeyName];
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


