import { ValidationError, type CollectionBeforeValidateHook, type CollectionSlug } from 'payload'

/**
 * Tell the editor which entry already uses this slug. Without it the unique
 * index refuses the save, and Payload doesn't recognise D1's error, so the
 * editor only sees a 500. Runs after the slug field's own hook has filled it.
 * `path` is the field that shows the message.
 */
export const uniqueSlug =
  (collection: CollectionSlug, label: string, title: string, path: string): CollectionBeforeValidateHook =>
  async ({ data, originalDoc, req, context }) => {
    const slug = data?.slug
    // Bulk imports check their own duplicates.
    if (context.disableRevalidate || typeof slug !== 'string' || !slug || slug === originalDoc?.slug) return data
    const { docs } = await req.payload.find({
      collection,
      where: { slug: { equals: slug }, ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}) },
      limit: 1,
      depth: 0,
      pagination: false,
      req,
    })
    const taken = docs[0] as unknown as Record<string, unknown> | undefined
    if (!taken) return data
    const message = `มี${label} "${String(taken[title] ?? slug).trim()}" อยู่แล้ว ค้นหาแล้วเลือกจากรายการได้เลย ไม่ต้องสร้างใหม่`
    throw new ValidationError({ collection, errors: [{ message, path }], req }, req.t)
  }
