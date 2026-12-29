import { isDraftSave } from './draft-save'
import { liveDocBefore } from './live-doc'
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, Payload, PayloadRequest } from 'payload'

const ids = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((t) => (typeof t === 'object' && t ? Number((t as { id: unknown }).id) : Number(t))).filter(Boolean) : []

/** Recount published posts for the given tags. */
export async function recountTags(payload: Payload, tagIds: number[], req?: PayloadRequest) {
  // The Local API merges `context` into the shared req. Put the original back,
  // or disableRevalidate leaks into the story's own revalidate hook, which
  // then never tells the website about the story.
  const context = req?.context
  try {
    for (const id of new Set(tagIds)) {
      const { totalDocs } = await payload.count({
        collection: 'posts',
        where: { and: [{ tags: { contains: id } }, { _status: { equals: 'published' } }] },
        req,
      })
      await payload.update({
        collection: 'tags',
        id,
        data: { postCount: totalDocs },
        context: { disableRevalidate: true },
        req,
      })
    }
  } finally {
    if (req && context) req.context = context
  }
}

export const updateTagCounts: CollectionAfterChangeHook = async ({ doc, previousDoc, req, context }) => {
  if (context.disableTagCounts || isDraftSave(req)) return doc
  const live = liveDocBefore(req, 'posts', doc.id, previousDoc)
  // Draft autosaves of an unpublished story never change public counts.
  if (doc._status !== 'published' && live?._status !== 'published') return doc
  const before = ids(live?.tags)
  const after = ids(doc.tags)
  const statusChanged = live?._status !== doc._status
  const changed = statusChanged ? [...before, ...after] : [...before.filter((t) => !after.includes(t)), ...after.filter((t) => !before.includes(t))]
  if (changed.length) await recountTags(req.payload, changed, req)
  return doc
}

export const updateTagCountsOnDelete: CollectionAfterDeleteHook = async ({ doc, req, context }) => {
  if (context.disableTagCounts) return doc
  const t = ids(doc.tags)
  if (t.length) await recountTags(req.payload, t, req)
  return doc
}
