"use client";

import { useEffect } from "react";

/** Reports this 404 to the 404 Monitor (src/app/api/404/route.ts) once per page view. */
export function NotFoundBeacon() {
  useEffect(() => {
    const body = JSON.stringify({ path: location.pathname + location.search, referrer: document.referrer || undefined });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/404", blob)) {
      fetch("/api/404", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  }, []);
  return null;
}
