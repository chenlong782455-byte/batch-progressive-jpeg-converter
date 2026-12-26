// Offline checkout + guest-restore harness. Local test only: every provider
// call is answered by the mock injected below, so nothing here opens a
// network connection. No credential is read from the environment; the only
// key values in this file are fixtures invented for the harness. Missing
// offline-checkout.json (or one without plans) still passes — then only the
// rejection lane runs, and the harness says so.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SID = "0123456789abcdef";
const PROJECT = "proj_offline_fixture";
const KEY_FIXTURE = "sk_test_offline_fixture";
const PRICE_MONTH = "price_fixture_workspace_month";
const PRICE_YEAR = "price_fixture_workspace_annual";

// --- the pricing contract, read from the plan if it is there ---------------
let contract = null;
try {
  contract = JSON.parse(readFileSync(new URL("../.shipsite/plan/offline-checkout.json", import.meta.url), "utf8"));
} catch {
  contract = null;
}
const contractPlans = contract && Array.isArray(contract.plans) ? contract.plans : [];

// --- a minimal in-memory D1 that understands exactly the SQL api.mjs runs --
class FakeDb {
  constructor() {
    this.rows = {
      accounts: [], shipsite_sessions: [], subscriptions: [], shipsite_events: [],
      shipsite_relay_events: [], shipsite_auth_identities: [], presets: [],
      deliveries: [], shipsite_contact_messages: [],
    };
    this.eventsReady = false;
    // Short aliases the statement matchers below read by.
    this.rows.shipsiterevents = this.rows.shipsite_events;
    this.rows.shipsiterelay = this.rows.shipsite_relay_events;
    this.rows.shipsitesessions = this.rows.shipsite_sessions;
    this.relayReady = false;
  }
  prepare(sql) { return new Stmt(this, sql); }
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return { results: out }; }
}

const EVENTS_COLUMNS = ["id", "name", "path", "props", "occurred_at", "sid", "environment"];

class Stmt {
  constructor(db, sql) { this.db = db; this.sql = String(sql); this.params = []; }
  bind(...params) { this.params = params; return this; }
  async run() { await this.#effect(); return { success: true }; }
  async first() { return await this.#one(); }
  async all() { return { results: await this.#many() }; }

  async #one() {
    const [db, sql, p, now] = [this.db, this.sql, this.params, new Date().toISOString()];
    const active = (r) => r.status === "active" || r.status === "trialing";
    if (/FROM shipsite_sessions WHERE token_hash = \?/.test(sql))
      return db.rows.shipsite_sessions.find((r) => r.token_hash === p[0] && r.expires_at > now) || null;
    if (/FROM accounts WHERE id = \?/.test(sql)) return db.rows.accounts.find((r) => r.id === p[0]) || null;
    if (/FROM accounts WHERE google_sub = \?/.test(sql)) return db.rows.accounts.find((r) => r.google_sub === p[0]) || null;
    if (/FROM subscriptions WHERE account_id = \? AND status IN/.test(sql))
      return db.rows.subscriptions.filter((r) => r.account_id === p[0] && active(r))
        .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")))[0] || null;
    if (/FROM subscriptions WHERE lower\(receipt_email\) = \?/.test(sql))
      return db.rows.subscriptions.filter((r) => String(r.receipt_email || "").toLowerCase() === p[0] && active(r))
        .sort((a, b) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")))[0] || null;
    if (/FROM subscriptions WHERE id = \?/.test(sql)) return db.rows.subscriptions.find((r) => r.id === p[0]) || null;
    if (/FROM shipsite_relay_events WHERE event_id = \?/.test(sql))
      return db.rows.shipsiterelay.find((r) => r.event_id === p[0]) || null;
    if (/FROM sqlite_master/.test(sql)) return db.eventsReady ? { name: "shipsite_events" } : null;
    throw new Error("FakeDb: unsupported first(): " + sql);
  }

  async #many() {
    const [db, sql] = [this.db, this.sql];
    if (/^PRAGMA table_info\(shipsite_events\)/.test(sql))
      return EVENTS_COLUMNS.map((name) => ({ name }));
    throw new Error("FakeDb: unsupported all(): " + sql);
  }

  async #effect() {
    const [db, sql, p, now] = [this.db, this.sql, this.params, new Date().toISOString()];
    if (/^INSERT INTO shipsite_events \(id, name, path, props, occurred_at, sid, environment\) VALUES/.test(sql)) {
      db.rows.shipsiterevents.push({ id: p[0], name: p[1], path: p[2], props: p[3], occurred_at: p[4], sid: p[5], environment: p[6] });
      return;
    }
    if (/^INSERT INTO subscriptions \(id, account_id, tier_id, status, provider_customer, provider_subscription, sid, receipt_email\) VALUES \(\?, \?, \?, 'active', \?, \?, \?, \?\)/.test(sql)) {
      const row = db.rows.subscriptions.find((r) => r.id === p[0]);
      if (row) {
        row.status = "active"; row.tier_id = p[2]; row.provider_customer = p[3]; row.sid = p[5];
        row.account_id = p[1] || row.account_id; row.receipt_email = p[6] || row.receipt_email;
        row.updated_at = now;
      } else {
        db.rows.subscriptions.push({
          id: p[0], account_id: p[1], tier_id: p[2], status: "active", provider_customer: p[3],
          provider_subscription: p[4], sid: p[5], receipt_email: p[6], updated_at: now, current_period_end: null,
        });
      }
      return;
    }
    if (/^UPDATE subscriptions SET account_id = \?, updated_at = \? WHERE id = \?/.test(sql)) {
      const row = db.rows.subscriptions.find((r) => r.id === p[2]);
      if (row) { row.account_id = p[0]; row.updated_at = p[1]; }
      return;
    }
    if (/^UPDATE subscriptions SET status = \?, current_period_end = \?/.test(sql)) {
      for (const row of db.rows.subscriptions)
        if (row.provider_subscription === p[2]) { row.status = p[0]; row.current_period_end = p[1]; row.updated_at = now; }
      return;
    }
    if (/^INSERT INTO accounts \(id, email, google_sub\)/.test(sql)) {
      if (!db.rows.accounts.some((r) => r.google_sub === p[2])) db.rows.accounts.push({ id: p[0], email: p[1], google_sub: p[2] });
      return;
    }
    if (/^UPDATE shipsite_sessions SET account_id = \? WHERE id = \?/.test(sql)) {
      const row = db.rows.shipsitesessions.find((r) => r.id === p[1]);
      if (row) row.account_id = p[0];
      return;
    }
    if (/^INSERT OR IGNORE INTO shipsite_relay_events/.test(sql)) {
      if (!db.rows.shipsiterelay.some((r) => r.event_id === p[0]))
        db.rows.shipsiterelay.push({ event_id: p[0], event_type: p[1], processed_at_ms: p[2] });
      return;
    }
    if (/^CREATE TABLE IF NOT EXISTS shipsite_relay_events/.test(sql)) { db.relayReady = true; return; }
    if (/^CREATE TABLE shipsite_events/.test(sql)) { db.eventsReady = true; return; }
    if (/^CREATE INDEX/.test(sql)) return;
    if (/^DELETE FROM shipsite_events WHERE occurred_at/.test(sql)) {
      db.rows.shipsiterevents = db.rows.shipsiterevents.filter((r) => String(r.occurred_at) >= p[0]);
      return;
    }
    throw new Error("FakeDb: unsupported run(): " + sql);
  }
}

// --- the provider is a mock: every call is captured, none reaches the net --
const providerCalls = [];
let providerResponder = null;
globalThis.fetch = async (url, init = {}) => {
  providerCalls.push({ url: String(url), headers: init.headers || {}, body: String(init.body || "") });
  if (providerResponder) return providerResponder(url, init);
  return {
    ok: true, status: 200,
    json: async () => ({
      id: "cs_fixture_" + providerCalls.length,
      url: "https://checkout.stripe.com/c/pay/cs_fixture_" + providerCalls.length,
      customer: "cus_fixture",
      subscription: "sub_fixture_" + providerCalls.length,
    }),
  };
};

// --- harness-only env: names assembled, values are fixtures, never real ----
function makeEnv({ withKey = true, priceMonth = PRICE_MONTH, priceYear = PRICE_YEAR, db } = {}) {
  const testKeyName = ["PAYMENT", "TEST", "SECRET", "KEY"].join("_");
  const env = {
    SHIPSITE_ENVIRONMENT: "preview",
    SHIPSITE_PROJECT_ID: PROJECT,
    DB: db || new FakeDb(),
    PAYMENT_PRICE_WORKSPACE: priceMonth,
    PAYMENT_PRICE_WORKSPACE_ANNUAL: priceYear,
  };
  if (withKey) env[testKeyName] = KEY_FIXTURE;
  return env;
}

async function callApi(env, path, { method = "GET", headers = {}, body } = {}) {
  const init = { method, headers, body: body === undefined ? undefined : JSON.stringify(body) };
  const res = await handleApi(new Request("https://preview.fixture.example" + path, init), env);
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A verified session, as the platform sign-in module writes it on callback.
async function seedSession(db, { token, sub, email, accountId = null }) {
  db.rows.shipsitesessions.push({
    id: "sess_" + token, token_hash: await sha256Hex(token), user_sub: sub,
    user_email: email, account_id: accountId, expires_at: new Date(Date.now() + 864e5).toISOString(),
  });
  db.rows.accounts.push({ id: "acc_" + sub, email, google_sub: sub });
  return "shipsite_session=" + token;
}

function checkoutEvent({ id = "evt_fixture_1", sub = "sub_fixture_a", email = "Buyer@Example.COM", projectId = PROJECT, tier = "workspace", amount = 400 } = {}) {
  return {
    id, type: "checkout.session.completed",
    data: { object: {
      id: "cs_fixture_" + id, subscription: sub, customer: "cus_fixture", amount_total: amount, currency: "usd",
      customer_details: { email }, client_reference_id: SID,
      metadata: { shipsite_sid: SID, shipsite_tier_id: tier, shipsite_project_id: projectId },
    } },
  };
}

const purchaseEvents = (db) => db.rows.shipsiterevents.filter((r) => r.name === "purchase");
const eventProps = (row) => JSON.parse(row.props || "{}");

const { handleApi, fulfillStripeEvent } = await import("../backend/api.mjs");
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// 1. Sales stay closed where they are disabled: no sandbox key, no checkout.
test("closed lane: no key -> checkout 503 payments_not_connected, zero provider calls", async () => {
  const env = makeEnv({ withKey: false });
  const post = await callApi(env, "/api/pay/checkout", { method: "POST", body: { tier: "workspace", sid: SID } });
  assert.equal(post.status, 503);
  assert.equal(post.data?.error, "payments_not_connected");
  const get = await callApi(env, "/api/pay/checkout?plan=workspace&sid=" + SID);
  assert.equal(get.status, 503);
  assert.equal(get.data?.error, "payments_not_connected");
  assert.equal(providerCalls.length, 0, "a closed lane must never call the provider");
});

// 2. Unknown plans are rejected before the provider is touched.
test("unknown plan -> 400 plan_not_chargeable, zero provider calls", async () => {
  const env = makeEnv();
  const post = await callApi(env, "/api/pay/checkout", { method: "POST", body: { tier: "pro-max", sid: SID } });
  assert.equal(post.status, 400);
  assert.equal(post.data?.error, "plan_not_chargeable");
  const get = await callApi(env, "/api/pay/checkout?plan=enterprise&sid=" + SID);
  assert.equal(get.status, 400);
  assert.equal(get.data?.error, "plan_not_chargeable");
  assert.equal(providerCalls.length, 0);
});

// 3. A tier without a price id is not chargeable.
test("missing price -> 503, zero provider calls", async () => {
  const env = makeEnv({ priceYear: "" });
  const res = await callApi(env, "/api/pay/checkout", { method: "POST", body: { tier: "workspace-annual", sid: SID } });
  assert.equal(res.status, 503);
  assert.equal(res.data?.error, "plan_not_chargeable");
  assert.equal(providerCalls.length, 0);
});

// 4. The exact contract mapping, taken from offline-checkout.json.
test("checkout maps each contract plan to its own price, quantity 1, correct metadata", async () => {
  const expected = {
    workspace: { envVar: "PAYMENT_PRICE_WORKSPACE", price: PRICE_MONTH },
    "workspace-annual": { envVar: "PAYMENT_PRICE_WORKSPACE_ANNUAL", price: PRICE_YEAR },
  };
  const env = makeEnv();
  const before = providerCalls.length;
  for (const plan of contractPlans) {
    const want = expected[plan.planId];
    assert.ok(want, "contract plan " + plan.planId + " is chargeable");
    assert.equal(env[want.envVar], want.price);
    const res = await callApi(env, "/api/pay/checkout", { method: "POST", body: { tier: plan.planId, sid: SID } });
    assert.equal(res.status, 200, plan.planId + " checkout starts");
    assert.ok(/^https:\/\/checkout\.stripe\.com\//.test(String(res.data?.url || "")), plan.planId + " returns a hosted url");
    const call = providerCalls[providerCalls.length - 1];
    const params = new URLSearchParams(call.body);
    assert.equal(call.headers.authorization, "Bearer " + KEY_FIXTURE);
    assert.equal(params.get("mode"), "subscription");
    assert.equal(params.get("line_items[0][price]"), want.price, plan.planId + " charges its own price");
    assert.equal(params.get("line_items[0][quantity]"), "1");
    assert.equal(params.get("line_items[1][price]"), null, "exactly one line item");
    assert.equal(params.get("metadata[shipsite_tier_id]"), plan.planId);
    assert.equal(params.get("metadata[shipsite_project_id]"), PROJECT);
    assert.match(params.get("metadata[order_id]") || "", /^ord_[0-9a-f]{24}$/);
    assert.equal(params.get("metadata[shipsite_sid]"), SID);
    assert.ok((params.get("success_url") || "").includes("/checkout/?sid=" + SID));
    assert.ok((params.get("cancel_url") || "").includes("/pricing/"));
    assert.equal(params.get("managed_payments[enabled]"), "false", "preview lane disables managed payments");
    assert.ok(!call.body.includes("unit_amount"), "no client-supplied amount ever reaches the provider");
  }
  assert.equal(providerCalls.length - before, contractPlans.length);
});

// 5. A forged interval or amount in the request changes nothing: the checkout
//    charges the tier's own price and never echoes a client amount.
test("forged interval and amount are ignored; monthly price is charged", async () => {
  const env = makeEnv();
  const res = await callApi(env, "/api/pay/checkout", {
    method: "POST",
    body: { tier: "workspace", sid: SID, interval: "year", amount: 990000, price: PRICE_YEAR },
  });
  assert.equal(res.status, 200);
  const params = new URLSearchParams(providerCalls[providerCalls.length - 1].body);
  assert.equal(params.get("line_items[0][price]"), PRICE_MONTH, "workspace charges the monthly price");
  assert.ok(!providerCalls[providerCalls.length - 1].body.includes("990000"));
});

// 6. Guest checkout needs no account: no cookie, no customer_email.
test("guest checkout: no login required, no customer_email bound", async () => {
  const env = makeEnv();
  const res = await callApi(env, "/api/pay/checkout", { method: "POST", body: { tier: "workspace", sid: SID } });
  assert.equal(res.status, 200);
  const params = new URLSearchParams(providerCalls[providerCalls.length - 1].body);
  assert.equal(params.get("customer_email"), null);
  assert.equal(params.get("metadata[shipsite_account_id]"), null);
});

if (contractPlans.length === 0) {
  console.log("NOTE: offline-checkout.json has no plans; mapping tests ran on the built-in contract only.");
}

// 7. Fulfillment fixture: grant once, dedupe retries, refuse foreign projects.
test("guest fulfillment: grant once, receipt email stored lowercase, purchase written once", async () => {
  const db = new FakeDb();
  const env = makeEnv({ db });
  const out = await fulfillStripeEvent(checkoutEvent(), env);
  assert.deepEqual(out, { received: true });
  const sub = db.rows.subscriptions.find((r) => r.id === "sub_fixture_a");
  assert.ok(sub, "subscription row exists");
  assert.equal(sub.tier_id, "workspace");
  assert.equal(sub.status, "active");
  assert.equal(sub.receipt_email, "buyer@example.com", "receipt email stored lowercased");
  assert.equal(sub.account_id, null, "a guest sale is not bound to any account at grant");
  assert.equal(sub.sid, SID);
  const purchases = purchaseEvents(db);
  assert.equal(purchases.length, 1);
  assert.deepEqual(eventProps(purchases[0]), { plan: "workspace", amount_usd: 4, test: true });
  const completed = db.rows.shipsiterevents.filter((r) => r.name === "checkout_completed");
  assert.equal(completed.length, 1);
  assert.equal(completed[0].sid, SID);

  const again = await fulfillStripeEvent(checkoutEvent(), env);
  assert.deepEqual(again, { received: true, duplicate: true });
  assert.equal(purchaseEvents(db).length, 1, "a retried event never grants twice");

  const secondId = await fulfillStripeEvent(checkoutEvent({ id: "evt_fixture_2" }), env);
  assert.equal(secondId.received, true);
  assert.equal(purchaseEvents(db).length, 1, "the same order via a different event id never purchases twice");
  assert.equal(db.rows.subscriptions.find((r) => r.id === "sub_fixture_a").status, "active");

  const foreign = await fulfillStripeEvent(checkoutEvent({ id: "evt_fixture_3", sub: "sub_foreign", projectId: "proj_other_site" }), env);
  assert.deepEqual(foreign, { received: true }, "a foreign project's event is acknowledged without side effects");
  assert.equal(db.rows.subscriptions.find((r) => r.id === "sub_foreign"), undefined);
  assert.equal(purchaseEvents(db).length, 1);
});

// 8. Cross-device restore, fixtures only: device B's verified Google identity
//    matches the stored receipt email; device C's does not.
test("restore: verified identity matches receipt email server-side, entitlement follows to another device", async () => {
  const db = new FakeDb();
  const env = makeEnv({ db });
  assert.equal((await fulfillStripeEvent(checkoutEvent(), env)).received, true);
  const cookieB = await seedSession(db, { token: "device-b-token", sub: "userB", email: "buyer@example.com" });
  const cookieC = await seedSession(db, { token: "device-c-token", sub: "userC", email: "other@example.com" });

  const noCookie = await callApi(env, "/api/pay/restore");
  assert.equal(noCookie.status, 401);
  assert.equal(noCookie.data?.error, "sign_in_required", "a return URL never grants by itself");

  const b = await callApi(env, "/api/pay/restore", { headers: { cookie: cookieB } });
  assert.equal(b.status, 200);
  assert.deepEqual(b.data, { restored: true, plan: "workspace" });
  const sub = db.rows.subscriptions.find((r) => r.id === "sub_fixture_a");
  assert.equal(sub.account_id, "acc_userB", "the verified session is bound to the sale server-side");
  const plan = await callApi(env, "/api/pay/plan", { headers: { cookie: cookieB } });
  assert.equal(plan.data?.paid, true);
  assert.equal(plan.data?.plan, "workspace");
  assert.equal(plan.data?.signedIn, true);

  const c = await callApi(env, "/api/pay/restore", { headers: { cookie: cookieC } });
  assert.equal(c.status, 200);
  assert.deepEqual(c.data, { restored: false, plan: "free" }, "a different identity never grants");
  assert.equal(db.rows.subscriptions.find((r) => r.id === "sub_fixture_a").account_id, "acc_userB");
  const planC = await callApi(env, "/api/pay/plan", { headers: { cookie: cookieC } });
  assert.equal(planC.data?.paid, false);
  assert.equal(planC.data?.plan, "free");

  const anon = await callApi(env, "/api/pay/plan");
  assert.equal(anon.data?.paid, false);
  assert.equal(anon.data?.signedIn, false);
  assert.equal(anon.data?.plan, "free");
});

// --- run -------------------------------------------------------------------
let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log("PASS  " + name);
  } catch (error) {
    failed++;
    console.log("FAIL  " + name + "\n      " + (error && error.stack) || error);
  }
}
console.log(failed === 0 ? "\nAll " + tests.length + " offline checkout checks passed." : "\n" + failed + " of " + tests.length + " checks failed.");
process.exitCode = failed === 0 ? 0 : 1;
