/**
 * Redirects managed in the CMS (collection "redirects"), applied by
 * src/proxy.ts before any page renders. Each server instance keeps the rule
 * list in memory and refreshes it about once a minute, so a lookup costs no
 * database query and a CMS change is live within a minute.
 */

export type RedirectRule = {
  id: number;
  from: string;
  match: "exact" | "prefix" | "regex";
  to?: string | null;
  type: "301" | "302" | "307" | "410";
};

type Compiled = {
  exact: Map<string, RedirectRule>;
  prefix: RedirectRule[];
  regex: { rule: RedirectRule; re: RegExp }[];
};

const CMS_URL = (process.env.CMS_URL || "https://cms.agrinewsthai.com").replace(/\/$/, "");
const TTL = 60_000;
/** After a failed load, try again this soon (and keep serving the old list). */
const RETRY = 15_000;

let compiled: Compiled = { exact: new Map(), prefix: [], regex: [] };
let loadedAt = 0;
/** When the current background refresh started (0 = none running). */
let refreshingSince = 0;

/** Same shape the CMS stores: decoded, leading slash, no trailing slash, lower case for matching. */
export function normalizePath(pathname: string, search = ""): string {
  let p = pathname;
  try {
    p = decodeURI(p);
  } catch {
    /* keep raw */
  }
  if (p.length > 1) p = p.replace(/\/+$/, "");
  let q = search.replace(/^\?/, "");
  try {
    q = decodeURIComponent(q);
  } catch {
    /* keep raw */
  }
  return q ? `${p}?${q}` : p;
}

const key = (s: string) => s.toLowerCase();

function compile(rules: RedirectRule[]): Compiled {
  const out: Compiled = { exact: new Map(), prefix: [], regex: [] };
  for (const r of rules) {
    if (!r.from) continue;
    if (r.match === "regex") {
      try {
        out.regex.push({ rule: r, re: new RegExp(r.from, "i") });
      } catch {
        /* invalid pattern: skip */
      }
    } else if (r.match === "prefix") out.prefix.push({ ...r, from: key(r.from) });
    else out.exact.set(key(r.from), r);
  }
  // Longest prefix wins.
  out.prefix.sort((a, b) => b.from.length - a.from.length);
  return out;
}

/** Data-centre cache shared by instances (Workers only; absent in Node). */
const edgeCache = () => (globalThis as { caches?: { default?: Cache } }).caches?.default;
const EDGE_KEY = "https://www.agrinewsthai.com/__redirect-rules";

/** Fill a fresh instance from the data-centre cache; true when it had a list. */
async function loadFromEdge(): Promise<boolean> {
  try {
    const res = await edgeCache()?.match(EDGE_KEY);
    if (!res) return false;
    const { at, docs } = (await res.json()) as { at: number; docs: RedirectRule[] };
    compiled = compile(docs);
    loadedAt = at;
    return true;
  } catch {
    return false;
  }
}

async function load(): Promise<void> {
  const qs = new URLSearchParams({
    "where[enabled][equals]": "true",
    limit: "5000",
    pagination: "false",
    depth: "0",
    "select[from]": "true",
    "select[match]": "true",
    "select[to]": "true",
    "select[type]": "true",
  });
  try {
    const res = await fetch(`${CMS_URL}/api/redirects?${qs}`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`CMS ${res.status}`);
    const body = (await res.json()) as { docs?: RedirectRule[] };
    const docs = body.docs ?? [];
    compiled = compile(docs);
    loadedAt = Date.now();
    await edgeCache()
      ?.put(
        EDGE_KEY,
        new Response(JSON.stringify({ at: loadedAt, docs }), { headers: { "content-type": "application/json", "cache-control": "max-age=86400" } })
      )
      .catch(() => undefined);
  } catch {
    // Keep the previous list; retry soon.
    loadedAt = Date.now() - TTL + RETRY;
  }
}

/**
 * Current rules. A fresh instance takes the data centre's copy, and waits for
 * the CMS only when there is none; stale rules refresh in the background. Workers can't share a promise between requests (one
 * started by a request that has ended never settles), so every request awaits
 * or hands to `background` only a load it started itself.
 */
export async function rules(background: (p: Promise<unknown>) => void): Promise<Compiled> {
  if (loadedAt === 0 && !(await loadFromEdge())) {
    await load();
    return compiled;
  }
  const now = Date.now();
  if (now - loadedAt > TTL && now - refreshingSince > 5000) {
    refreshingSince = now;
    background(load().finally(() => (refreshingSince = 0)));
  }
  return compiled;
}

export type Match = { rule: RedirectRule; destination: string | null };

/** The rule for this request, and where it sends it (null for 410). */
export function match(c: Compiled, pathname: string, search: string): Match | null {
  const path = normalizePath(pathname);
  const full = normalizePath(pathname, search);
  const hit =
    c.exact.get(key(full)) ??
    c.exact.get(key(path)) ??
    null;
  if (hit) return { rule: hit, destination: hit.type === "410" ? null : (hit.to ?? null) };

  const lower = key(path);
  for (const r of c.prefix) {
    if (lower.startsWith(r.from)) {
      // Carry the rest of the path over: /old/a/b → /new/a/b.
      const rest = path.slice(r.from.length);
      const to = r.to ? r.to.replace(/\/+$/, "") + rest : null;
      return { rule: r, destination: r.type === "410" ? null : to };
    }
  }
  for (const { rule, re } of c.regex) {
    if (re.test(path)) return { rule, destination: rule.type === "410" ? null : path.replace(re, rule.to ?? "") };
  }
  return null;
}

// ---------- hit counts (sent to the CMS in batches) ----------

const hits = new Map<number, number>();
let lastFlush = Date.now();

export function countHit(id: number, background: (p: Promise<unknown>) => void) {
  hits.set(id, (hits.get(id) ?? 0) + 1);
  if (Date.now() - lastFlush < 30_000) return;
  lastFlush = Date.now();
  const batch = Object.fromEntries(hits);
  hits.clear();
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return;
  background(
    fetch(`${CMS_URL}/api/redirects/hits`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ hits: batch }),
    }).catch(() => undefined)
  );
}
