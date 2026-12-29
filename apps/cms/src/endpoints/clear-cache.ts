import type { CollectionSlug, Endpoint, PayloadRequest } from 'payload'
import { ALL_CMS_TAG, notify, tagsFor } from '../hooks/revalidate'

const roleOf = (req: PayloadRequest) => (req.user as { role?: string } | null)?.role

/**
 * POST /api/{collection}/{id}/clear-cache — the "ล้างแคชหน้าเว็บ" button on
 * the edit screen. Clears the same website pages a publish would (the
 * document's own page and the lists it is in), without saving anything.
 * Any signed-in staff member.
 */
export const clearDocCache = (collection: CollectionSlug): Endpoint => ({
  path: '/:id/clear-cache',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return Response.json({ ok: false }, { status: 401 })
    const id = req.routeParams?.id as string | undefined
    if (!id) return Response.json({ ok: false }, { status: 400 })
    // The live (published) copy: that is what the website shows.
    const doc = await req.payload
      .findByID({ collection, id, depth: 0, draft: false, overrideAccess: false, user: req.user, req, disableErrors: true })
      .catch((): null => null)
    if (!doc) return Response.json({ ok: false }, { status: 404 })
    const tags = tagsFor(collection, doc as unknown as Record<string, unknown>)
    const ok = await notify(tags, req)
    return Response.json({ ok, cleared: tags.length }, { status: ok ? 200 : 502 })
  },
})

/**
 * POST /api/clear-cache — "ล้างแคชทั้งเว็บ" on the dashboard, admins only.
 * Every page that shows CMS content re-renders on its next visit, which costs
 * one cache write per page: meant for rare cases, not routine use.
 */
export const clearAllCache: Endpoint = {
  path: '/clear-cache',
  method: 'post',
  handler: async (req) => {
    if (roleOf(req) !== 'admin') return Response.json({ ok: false }, { status: 403 })
    const ok = await notify([ALL_CMS_TAG], req)
    req.payload.logger.info(`clear-cache: whole site by user ${req.user?.id} (${ok ? 'ok' : 'failed'})`)
    return Response.json({ ok }, { status: ok ? 200 : 502 })
  },
}
