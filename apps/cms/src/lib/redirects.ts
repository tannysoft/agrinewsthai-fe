import { timingSafeEqual } from 'node:crypto'
import type { PayloadRequest } from 'payload'

/**
 * "https://www.agrinewsthai.com/ข่าว/%E0%B8…/?x=1" → "/ข่าว/…?x=1": no host,
 * leading slash, readable (decoded) Thai, no trailing slash. The website
 * normalizes request paths the same way before matching.
 */
export function normalizePath(input: string): string {
  let s = input.trim()
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s)
      s = u.pathname + u.search
    } catch {
      /* keep as typed */
    }
  }
  if (!s.startsWith('/')) s = `/${s}`
  try {
    s = decodeURI(s)
  } catch {
    /* malformed escapes: keep as typed */
  }
  const [path, query] = s.split(/\?(.*)/s, 2)
  const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path
  return query ? `${trimmed}?${query}` : trimmed
}

/** Calls from the website worker carry `Authorization: Bearer <REVALIDATE_SECRET>`. */
export function fromWebsite(req: PayloadRequest): boolean {
  const secret = process.env.REVALIDATE_SECRET
  const given = req.headers.get('authorization') ?? ''
  if (!secret) return false
  const a = Buffer.from(given)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Request body as JSON, or null when missing or malformed. */
export async function readJson(req: PayloadRequest): Promise<unknown> {
  try {
    return req.json ? await req.json() : null
  } catch {
    return null
  }
}
