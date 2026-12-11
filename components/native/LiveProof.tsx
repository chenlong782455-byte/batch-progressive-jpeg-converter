"use client";

// The trust line beside the offer: the site's own real results, counted from
// its own event store (backend/api.mjs, GET /api/_site/stats). The number is
// never invented: it renders whatever the store really holds, including an
// honest 0 for an empty week — a week with no conversions says so.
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
  if (images === null) return null;
  return (
    <p className={className ? `live-proof ${className}` : "live-proof"} data-shipsite-live-results={images}>
      {label.replace("{n}", String(images))}
    </p>
  );
}
