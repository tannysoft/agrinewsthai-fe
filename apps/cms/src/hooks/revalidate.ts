import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'
import { WEB_URL } from '../lib/env'
import { isDraftSave } from './draft-save'
import { liveDocBefore } from './live-doc'

/**
 * Tell the website which cached data changed. The website maps these tags
 * onto its fetch cache (see apps/web/src/app/api/revalidate/route.ts).
 * Skipped during bulk imports (`context.disableRevalidate`).
 */
export async function notify(
  tags: string[],
  req: { payload: { logger: { warn: (m: string) => void } } },
): Promise<boolean> {
  const secret = process.env.REVALIDATE_SECRET
  if (!secret || !tags.length) return false
  try {
    const res = await fetch(`${WEB_URL}/api/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      body: JSON.stringify({ tags }),
    })
    if (!res.ok) req.payload.logger.warn(`revalidate ${res.status}: ${tags.join(',')}`)
    return res.ok
  } catch (err) {
    req.payload.logger.warn(`revalidate failed: ${(err as Error).message}`)
    return false
  }
}

/** Website tag on every CMS fetch (apps/web/src/lib/payload.ts): clears all CMS content at once. */
export const ALL_CMS_TAG = 'cms'

/** Ids of a relationship value: an id, a populated doc, or a list of either. */
const ids = (v: unknown): (string | number)[] =>
  (Array.isArray(v) ? v : v == null ? [] : [v])
    .map((x) => (x && typeof x === 'object' ? (x as { id?: string | number }).id : (x as string | number)))
    .filter((x): x is string | number => x !== undefined && x !== null && x !== '')

const isFuture = (iso: unknown) => typeof iso === 'string' && Date.parse(iso) > Date.now()

/**
 * Website cache tags a saved document touches (apps/web/src/lib/payload.ts).
 * A story clears its own page, the lists of its categories, tags and author,
 * and the unfiltered lists ("posts": home, feeds, sitemaps) — not every page
 * on the site. "schedule" is added when it is (or was) scheduled for later.
 */
export const tagsFor = (collection: string, doc: Record<string, unknown>): string[] => {
  const id = doc.id
  switch (collection) {
    case 'posts':
      return [
        'posts',
        `post-${id}`,
        ...ids(doc.categories).map((c) => `cat-posts-${c}`),
        ...ids(doc.tags).map((t) => `tag-posts-${t}`),
        ...ids(doc.author).map((a) => `author-posts-${a}`),
        ...(isFuture(doc.publishedAt) ? ['schedule'] : []),
      ]
    case 'pages':
      return ['pages', `page-${doc.slug}`]
    case 'categories':
      return ['categories', 'posts', `cat-posts-${id}`]
    case 'tags':
      return ['tags', `tag-${doc.slug}`]
    default:
      return [collection]
  }
}

export const revalidateAfterChange =
  (collection: string): CollectionAfterChangeHook =>
  async ({ doc, previousDoc, req, context }) => {
    if (context.disableRevalidate || isDraftSave(req)) return doc
    const before = liveDocBefore(req, collection, doc.id, previousDoc)
    // Nothing public changed: never published before or after this save.
    if (doc._status === 'draft' && before?._status !== 'published') return doc
    const tags = new Set(tagsFor(collection, doc))
    // The old slug, categories, tags, author or schedule: lists it has left.
    // It is an empty object on create.
    if (before?.id) tagsFor(collection, before).forEach((t) => tags.add(t))
    await notify([...tags], req)
    return doc
  }

export const revalidateAfterDelete =
  (collection: string): CollectionAfterDeleteHook =>
  async ({ doc, req, context }) => {
    if (context.disableRevalidate) return doc
    await notify(tagsFor(collection, doc), req)
    return doc
  }
