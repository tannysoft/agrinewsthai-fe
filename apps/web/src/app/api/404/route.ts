import { after } from "next/server";

/**
 * 404 Monitor intake. The not-found page sends a beacon here from the
 * browser (src/components/NotFoundBeacon.tsx), so cached 404 pages still count and
 * file scanners that don't run JavaScript stay out of the log. Entries are
 * grouped per path and sent to the CMS (SEO → 404 Monitor) every ~10 seconds.
 */

const CMS_URL = (process.env.CMS_URL || "https://cms.agrinewsthai.com").replace(/\/$/, "");
const HOSTS = new Set(["www.agrinewsthai.com", "agrinewsthai.com", "new.agrinewsthai.com", "localhost:3000"]);
/** System files and exploit probes: not broken links anyone can fix. */
const JUNK = /(\.(php\d?|env|git|aspx?|jsp|cgi|sql|bak|old|ini|ya?ml|log|sh|zip|gz|tar|rar|7z|map|DS_Store)$)|(^\/(wp-admin|wp-login|wp-includes|xmlrpc|\.well-known|\.git|cgi-bin|vendor|node_modules)\b)/i;

type Entry = { hits: number; referer?: string; userAgent?: string };
const queue = new Map<string, Entry>();
let lastFlush = Date.now();

async function flush() {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !queue.size) return;
  const entries = [...queue].slice(0, 100).map(([path, e]) => ({ path, ...e }));
  for (const e of entries) queue.delete(e.path);
  await fetch(`${CMS_URL}/api/not-found-logs/hit`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ entries }),
  }).catch(() => undefined);
}

export async function POST(req: Request) {
  // Only our own pages report (beacons are same-origin).
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      if (!HOSTS.has(new URL(origin).host)) return new Response(null, { status: 403 });
    } catch {
      return new Response(null, { status: 403 });
    }
  }
  const body = (await req.json().catch(() => null)) as { path?: unknown; referrer?: unknown } | null;
  const path = typeof body?.path === "string" ? body.path.slice(0, 500) : "";
  if (!path.startsWith("/") || path.startsWith("/api/") || JUNK.test(path.split("?")[0])) {
    return new Response(null, { status: 204 });
  }

  // Keep the instance's memory bounded if something floods it.
  if (queue.size < 500 || queue.has(path)) {
    const e = queue.get(path) ?? { hits: 0 };
    e.hits++;
    const referrer = typeof body?.referrer === "string" ? body.referrer.slice(0, 500) : "";
    if (referrer) e.referer = referrer;
    const ua = req.headers.get("user-agent");
    if (ua) e.userAgent = ua.slice(0, 300);
    queue.set(path, e);
  }

  if (Date.now() - lastFlush > 10_000 || queue.size >= 50) {
    lastFlush = Date.now();
    after(flush);
  }
  return new Response(null, { status: 204 });
}
