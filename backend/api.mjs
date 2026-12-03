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

const PLANS = {
  free: { id: "free", name: "Free", price_usd: 0, period: "none", images: "unlimited in the browser", workspace: false },
  workspace: { id: "workspace", name: "Workspace", price_usd: 4, period: "month", images: "unlimited in the browser", workspace: true, presets: 20, deliveries: true },
  "workspace-annual": { id: "workspace-annual", name: "Workspace", price_usd: 39, period: "year", images: "unlimited in the browser", workspace: true, presets: 20, deliveries: true },
};

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/api/auth/config" && request.method === "GET") {
    return json({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
  }
  if (path === "/api/auth/google/start") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      const accept = request.headers.get("accept") || "";
      if (accept.includes("text/html")) return Response.redirect(origin(request, env) + "/account/?sign_in=unavailable", 302);
      return json({ error: "google_auth_not_configured" }, 409);
    }
    const state = await signState(env, { exp: Date.now() + 10 * 60 * 1000, n: crypto.randomUUID() });
    const redirect = origin(request, env) + "/api/auth/google/callback";
    const go = "https://accounts.google.com/o/oauth2/v2/auth?client_id=" + encodeURIComponent(env.GOOGLE_CLIENT_ID) +
      "&redirect_uri=" + encodeURIComponent(redirect) + "&response_type=code&scope=openid%20email&state=" + encodeURIComponent(state);
    return Response.redirect(go, 302);
  }
  if (path === "/api/auth/google/callback") {
    const state = await readState(env, url.searchParams.get("state"));
    const code = url.searchParams.get("code");
    if (!state || !code || !env.DB) return Response.redirect(origin(request, env) + "/account/?sign_in=failed", 302);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: origin(request, env) + "/api/auth/google/callback", grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return Response.redirect(origin(request, env) + "/account/?sign_in=failed", 302);
    const token = await tokenRes.json();
    const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: "Bearer " + token.access_token } }).then((r) => r.json());
    if (!info.sub || !info.email) return Response.redirect(origin(request, env) + "/account/?sign_in=failed", 302);
    let account = await env.DB.prepare("SELECT id FROM accounts WHERE google_sub = ?").bind(info.sub).first();
    const accountId = account?.id || crypto.randomUUID();
    if (!account) await env.DB.prepare("INSERT INTO accounts (id, email, google_sub) VALUES (?, ?, ?)").bind(accountId, info.email, info.sub).run();
    const sid = crypto.randomUUID();
    const exp = new Date(Date.now() + 30 * DAY * 1000).toISOString();
    await env.DB.prepare("INSERT INTO sessions (id, account_id, expires_at) VALUES (?, ?, ?)").bind(sid, accountId, exp).run();
    return new Response(null, { status: 302, headers: { location: origin(request, env) + "/account/", "set-cookie": cookie(sid, 30 * DAY) } });
  }
  if (path === "/api/auth/me") {
    const account = await accountFor(env, request);
    if (!account) return json({ signed_in: false });
    const sub = env.DB ? await env.DB.prepare("SELECT tier_id, status, current_period_end FROM subscriptions WHERE account_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1").bind(account.id).first() : null;
    return json({ signed_in: true, email: account.email, plan: sub?.tier_id || "free", plan_status: sub?.status || "none", current_period_end: sub?.current_period_end || null });
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    const id = sessionId(request);
    if (id && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
    return new Response(null, { status: 204, headers: { "set-cookie": cookie("", 0) } });
  }
  if (path === "/api/pay/plan") {
    return json({ plans: Object.values(PLANS), public_sales: false });
  }
  if (path === "/api/pay/checkout") {
    return json({ error: "payments_not_connected" }, 503);
  }
  if (path === "/api/pay/checkout-disabled") {
    const plan = url.searchParams.get("plan") || "";
    if (!PLANS[plan] || plan === "free") return json({ error: "unknown_plan" }, 400);
    const key = env.PAYMENT_SECRET_KEY || env.STRIPE_SECRET_KEY;
    if (!key) return json({ error: "payments_not_connected" }, 503);
    const account = await accountFor(env, request);
    const site = origin(request, env);
    const session = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        mode: "subscription",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(PLANS[plan].price_usd * 100),
        "line_items[0][price_data][recurring][interval]": plan === "workspace-annual" ? "year" : "month",
        "line_items[0][price_data][product_data][name]": "Workspace",
        "line_items[0][quantity]": "1",
        success_url: site + "/checkout/?status=paid&plan=" + plan,
        cancel_url: site + "/pricing/",
        client_reference_id: account?.id || "",
        "metadata[shipsite_tier_id]": plan,
        "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID || "",
      }),
    });
    const body = await session.json();
    if (!session.ok || !body.url) return json({ error: "checkout_failed" }, 502);
    return Response.redirect(body.url, 302);
  }
  if (path === "/api/pay/return") return Response.redirect(origin(request, env) + "/account/", 302);
  if (path === "/api/pay/portal") {
    const key = env.PAYMENT_SECRET_KEY || env.STRIPE_SECRET_KEY;
    const account = await accountFor(env, request);
    if (!key || !account || !env.DB) return json({ error: "portal_unavailable" }, 503);
    const sub = await env.DB.prepare("SELECT provider_customer FROM subscriptions WHERE account_id = ? AND provider_customer IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(account.id).first();
    if (!sub?.provider_customer) return json({ error: "no_subscription" }, 404);
    const portal = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ customer: sub.provider_customer, return_url: origin(request, env) + "/account/" }),
    });
    const body = await portal.json();
    if (!body.url) return json({ error: "portal_failed" }, 502);
    return Response.redirect(body.url, 302);
  }
  if (path === "/api/pay/webhook" && request.method === "POST") {
    const key = env.PAYMENT_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET;
    if (!key) return json({ error: "webhook_not_configured" }, 503);
    const raw = await request.text();
    const ok = await verifyStripe(raw, request.headers.get("stripe-signature") || "", key);
    if (!ok) return json({ error: "bad_signature" }, 400);
    const event = JSON.parse(raw);
    if (env.DB && (event.type === "checkout.session.completed" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted")) {
      const obj = event.data?.object || {};
      const tier = obj.metadata?.shipsite_tier_id || obj.metadata?.tier_id || "workspace";
      const status = event.type.endsWith("deleted") ? "canceled" : "active";
      const accountId = obj.client_reference_id || null;
      await env.DB.prepare(
        "INSERT INTO subscriptions (id, account_id, tier_id, status, provider_customer, provider_subscription, updated_at) VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at"
      ).bind(obj.subscription || obj.id, accountId, tier, status, obj.customer || null, obj.subscription || null).run();
    }
    return json({ received: true });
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
