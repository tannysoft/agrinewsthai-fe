import type { CollectionBeforeChangeHook, CollectionConfig, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-d1-sqlite'
import { isEditorOrAdmin, isStaff } from '../access'
import { fromWebsite, normalizePath, readJson } from '../lib/redirects'

/** Rows not seen for this long (and never redirected) are pruned. */
const KEEP_DAYS = 90

/**
 * Saving an entry with "Redirect ไปที่" filled in creates the redirect and
 * links it, so a 404 can be fixed from the monitor in one step.
 */
const createRedirect: CollectionBeforeChangeHook = async ({ data, originalDoc, req, operation }) => {
  if (operation !== 'update') return data
  const to = typeof data.redirectTo === 'string' ? data.redirectTo.trim() : ''
  const type = (data.redirectType as string) || '301'
  if (!to && type !== '410') return data
  const from = (data.path as string) ?? originalDoc?.path
  const created = await req.payload.create({
    collection: 'redirects',
    data: { from, to: to || undefined, type, match: 'exact', enabled: true, note: 'สร้างจาก 404 Monitor' } as never,
    req,
  })
  return { ...data, redirect: created.id, redirectTo: undefined, redirectType: undefined }
}

export const NotFoundLogs: CollectionConfig = {
  slug: 'not-found-logs',
  labels: { singular: '404', plural: '404 Monitor' },
  admin: {
    useAsTitle: 'path',
    defaultColumns: ['path', 'hits', 'lastSeenAt', 'referer', 'redirect'],
    group: 'SEO',
    listSearchableFields: ['path', 'referer'],
    description:
      'URL ที่มีคนเปิดแล้วไม่พบหน้า (นับจากเว็บจริง ไม่รวมบอทสแกนไฟล์ระบบ) เปิดรายการแล้วใส่ “Redirect ไปที่” เพื่อแก้ได้ทันที',
  },
  defaultSort: '-lastSeenAt',
  access: {
    // Referrers and user agents are internal.
    read: isStaff,
    // Rows come from the website through the /hit endpoint.
    create: () => false,
    update: isEditorOrAdmin,
    delete: isEditorOrAdmin,
  },
  hooks: { beforeChange: [createRedirect] },
  fields: [
    { name: 'path', label: 'URL', type: 'text', required: true, unique: true, index: true, admin: { readOnly: true } },
    { name: 'hits', label: 'จำนวนครั้ง', type: 'number', defaultValue: 0, index: true, admin: { readOnly: true } },
    {
      name: 'lastSeenAt',
      label: 'พบล่าสุด',
      type: 'date',
      index: true,
      admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    { name: 'referer', label: 'มาจาก (ล่าสุด)', type: 'text', admin: { readOnly: true } },
    { name: 'userAgent', label: 'User agent (ล่าสุด)', type: 'text', admin: { readOnly: true } },
    {
      name: 'redirect',
      label: 'Redirect ที่ใช้แก้',
      type: 'relationship',
      relationTo: 'redirects',
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      type: 'collapsible',
      label: 'แก้ด้วย redirect',
      admin: { condition: (data) => !data?.redirect },
      fields: [
        {
          name: 'redirectTo',
          label: 'Redirect ไปที่',
          type: 'text',
          virtual: true,
          admin: { description: 'เช่น /news/12345 บันทึกแล้วจะสร้าง redirect ให้ (เว็บใช้ได้ภายใน ~1 นาที)' },
        },
        {
          name: 'redirectType',
          label: 'ประเภท',
          type: 'select',
          virtual: true,
          defaultValue: '301',
          options: [
            { label: '301 ย้ายถาวร', value: '301' },
            { label: '302 ย้ายชั่วคราว', value: '302' },
            { label: '410 ลบถาวร (Gone)', value: '410' },
          ],
        },
      ],
    },
  ],
  endpoints: [
    {
      // { entries: [{ path, hits, referer, userAgent }] } batched by the website.
      path: '/hit',
      method: 'post',
      handler: async (req: PayloadRequest) => {
        if (!fromWebsite(req)) return Response.json({ ok: false }, { status: 401 })
        const body = (await readJson(req)) as {
          entries?: { path?: string; hits?: number; referer?: string; userAgent?: string }[]
        } | null
        const now = new Date().toISOString()
        const entries = (body?.entries ?? []).slice(0, 100)
        let n = 0
        for (const e of entries) {
          if (typeof e.path !== 'string' || !e.path) continue
          const path = normalizePath(e.path).slice(0, 500)
          const hits = Math.min(Math.max(Math.floor(Number(e.hits) || 1), 1), 100_000)
          const referer = typeof e.referer === 'string' ? e.referer.slice(0, 500) : null
          const ua = typeof e.userAgent === 'string' ? e.userAgent.slice(0, 300) : null
          await req.payload.db.drizzle.run(sql`
            INSERT INTO not_found_logs (path, hits, last_seen_at, referer, user_agent, updated_at, created_at)
            VALUES (${path}, ${hits}, ${now}, ${referer}, ${ua}, ${now}, ${now})
            ON CONFLICT(path) DO UPDATE SET
              hits = not_found_logs.hits + excluded.hits,
              last_seen_at = excluded.last_seen_at,
              referer = COALESCE(excluded.referer, not_found_logs.referer),
              user_agent = COALESCE(excluded.user_agent, not_found_logs.user_agent),
              updated_at = excluded.updated_at`)
          n++
        }
        // Now and then, drop old one-off misses so the table stays small.
        if (Math.random() < 0.02) {
          const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()
          await req.payload.db.drizzle.run(
            sql`DELETE FROM not_found_logs WHERE last_seen_at < ${cutoff} AND redirect_id IS NULL`,
          )
        }
        return Response.json({ ok: true, logged: n })
      },
    },
  ],
}
