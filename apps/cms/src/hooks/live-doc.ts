import type { CollectionBeforeChangeHook, PayloadRequest } from 'payload'
import { isDraftSave } from './draft-save'

type Doc = Record<string, unknown>

const liveDocs = new WeakMap<PayloadRequest, Map<string, Doc | null>>()
const key = (collection: string, id: unknown) => `${collection}/${id}`

/**
 * Remembers the document as the website shows it, just before a save replaces
 * it. Payload's `previousDoc` is the latest *version*: with unpublished edits
 * pending it is that draft, so unpublishing looked like draft → draft and a
 * changed category or tag looked unchanged.
 */
export const rememberLiveDoc: CollectionBeforeChangeHook = async ({ data, originalDoc, operation, collection, req }) => {
  if (operation !== 'update' || !originalDoc?.id || isDraftSave(req)) return data
  const doc = await req.payload.db.findOne<Doc & { id: number }>({
    collection: collection.slug,
    where: { id: { equals: originalDoc.id } },
    req,
  })
  const docs = liveDocs.get(req) ?? new Map<string, Doc | null>()
  liveDocs.set(req, docs.set(key(collection.slug, originalDoc.id), doc))
  return data
}

/** The document before this save, as the website had it; `previousDoc` when it wasn't recorded. */
export const liveDocBefore = (req: PayloadRequest, collection: string, id: unknown, previousDoc?: Doc): Doc | undefined =>
  liveDocs.get(req)?.get(key(collection, id)) ?? previousDoc
