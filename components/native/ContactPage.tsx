"use client";

import { useState } from "react";
import type { NativeRouteProps } from "./registry";
import { PageShell, PageIntro, CopySections } from "./PageShell";
import { uiStringsFor } from "@/lib/ui-strings";

export function ContactPage({ content, config, route }: NativeRouteProps) {
  const strings = uiStringsFor(config.language);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(strings.contactSending);
    try {
      const response = await fetch("/api/contact/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), message: data.get("message"), path: "/contact/" }),
      });
      setStatus(response.ok ? strings.contactStored : strings.contactFailed);
      if (response.ok) form.reset();
    } catch {
      setStatus(strings.contactFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell config={config} path={route.path} width="prose">
      <PageIntro h1={content.h1} lede={content.heroText} />
      <form className="contact-form" data-shipsite-contact data-capability="contact-note" data-operation="text-transform" onSubmit={onSubmit}>
        <label>
          Email
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <label>
          Message
          <textarea name="message" required rows={6} />
        </label>
        <button type="submit" className="btn btn-primary" aria-busy={busy}>{strings.contactSend}</button>
        <p data-shipsite-status role="status" aria-live="polite">{status}</p>
      </form>
      <CopySections sections={content.sections} />
    </PageShell>
  );
}
