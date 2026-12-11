"use client";

// The trust line beside the offer: the site's own real results, counted from
// its own event store (backend/api.mjs, GET /api/_site/stats). It renders only
// when the last 7 days hold at least one verified result — a number is never
// invented, and an empty week shows nothing rather than a made-up figure.
import { useEffect, useState } from "react";

export default function LiveProof({ label, className }: { label: string; className?: string }) {
  const [images, setImages] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/_site/stats", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data && typeof data.images7d === "number") setImages(data.images7d);
      })
      .catch(() => { /* no proof line without a real count */ });
    return () => { alive = false; };
  }, []);
  if (images === null || images < 1) return null;
  return (
    <p className={className ? `live-proof ${className}` : "live-proof"} data-shipsite-live-results={images}>
      {label.replace("{n}", String(images))}
    </p>
  );
}
