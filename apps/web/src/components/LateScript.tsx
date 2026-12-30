"use client";

import { useEffect } from "react";

/**
 * A third-party script added after hydration, at low priority. next/script
 * preloads its scripts as "high", so on phones they compete with the lead
 * photo (gtag alone is ~160 KB). Each `id` is added once per visit.
 */
export function LateScript({ id, src, attrs }: { id: string; src: string; attrs?: Record<string, string> }) {
  useEffect(() => {
    if (document.getElementById(id)) return;
    const s = document.createElement("script");
    s.id = id;
    s.async = true;
    s.fetchPriority = "low";
    for (const [k, v] of Object.entries(attrs ?? {})) s.setAttribute(k, v);
    s.src = src;
    document.head.appendChild(s);
  }, [id, src, attrs]);
  return null;
}
