"use client";

import { useEffect, useState } from "react";
import { uiStrings } from "@/lib/ui-strings";

// Trust beside the offer: this week's real count, fetched live from the site's
// own results API (/api/results/recent, a fixed 7-day window). When the API is
// unavailable it renders nothing — the site never shows a made-up number.
export default function TrustLine() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/results/recent?window=7", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("results api " + response.status))))
      .then((data) => {
        if (!alive) return;
        const images = data && typeof data.images === "number" ? data.images : NaN;
        if (Number.isFinite(images) && images >= 0) setCount(images);
      })
      .catch(() => { /* unavailable: render nothing rather than an estimate */ });
    return () => { alive = false; };
  }, []);
  if (count === null) return null;
  return <p className="trust-line">{count} {uiStrings.trustResults}</p>;
}
