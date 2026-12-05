export async function handleApi(request, env) {
  const url = new URL(request.url);
  if ((url.pathname === "/api/contact" || url.pathname === "/api/contact/") && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { body = {}; }
    const email = String(body.email || "").trim();
    const message = String(body.message || "").trim();
    if (!email || !message || !email.includes("@")) {
      return Response.json({ ok: false, error: "email_and_message_required" }, { status: 400 });
    }
    if (!env.DB) {
      return Response.json({ ok: false, error: "store_unavailable" }, { status: 503 });
    }
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, email, message) VALUES (?, ?, ?)"
    ).bind(`msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`, email.slice(0, 200), message.slice(0, 8000)).run();
    return Response.json({ ok: true });
  }
  if (url.pathname === "/api/pay/plan") {
    return Response.json({
      plans: {
        free: { priceUsd: 0, files: "unlimited", upload: false },
        workspace: { priceUsd: 4, period: "month", savedSettings: true, writtenRecord: true },
        "workspace-yearly": { priceUsd: 39, period: "year", savedSettings: true, writtenRecord: true },
      },
    });
  }
  if (url.pathname === "/api/pay/status") {
    return Response.json({ keysBound: false, mode: "test" });
  }
  if (url.pathname === "/api/auth/config") {
    return Response.json({ sign_in_ready: false });
  }
  if (url.pathname === "/api/auth/google/start") {
    return Response.redirect(new URL("/login/", url).toString(), 302);
  }
  if (url.pathname === "/api/_site/events" && request.method === "POST") {
    return Response.json({ ok: true });
  }
  return null;
}
