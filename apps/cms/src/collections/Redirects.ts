import type { CollectionConfig, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-d1-sqlite'
import { isEditorOrAdmin, isStaff } from '../access'
import { fromWebsite, normalizePath, readJson } from '../lib/redirects'

/**
 * Redirects (like Rank Math → Redirections). The website's proxy loads the
 * enabled rules about once a minute and applies them before rendering, so a
 * change here is live within a minute without a deploy.
 */
export const Redirects: CollectionConfig = {
  slug: 'redirects',
  labels: { singular: 'Redirect', plural: 'Redirects' },
  admin: {
    useAsTitle: 'from',
    defaultColumns: ['from', 'match', 'to', 'type', 'enabled', 'hits', 'lastHitAt'],
    group: 'SEO',
    listSearchableFields: ['from', 'to', 'note'],
    description: 'ย้าย URL เก่าไปหน้าใหม่ มีผลบนเว็บภายในประมาณ 1 นาทีหลังบันทึก',
  },
  defaultSort: '-updatedAt',
  access: {
    // The website reads the rule list; nothing in it is private.
    read: () => true,
    create: isStaff,
    update: isEditorOrAdmin,
    delete: isEditorOrAdmin,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (typeof data.from === 'string' && data.match !== 'regex') data.from = normalizePath(data.from)
        if (typeof data.to === 'string') data.to = data.to.trim()
        return data
      },
    ],
  },
  fields: [
    {
      name: 'from',
      label: 'URL ต้นทาง',
      type: 'text',
      required: true,
      index: true,
      admin: { description: 'เช่น /old-page หรือวาง URL เต็มก็ได้ (ระบบตัดโดเมนออกให้)' },
    },
    {
      name: 'match',
      label: 'วิธีจับคู่',
      type: 'select',
      required: true,
      defaultValue: 'exact',
      options: [
        { label: 'ตรงทั้งหมด', value: 'exact' },
        { label: 'ขึ้นต้นด้วย (ส่งส่วนที่เหลือต่อท้ายปลายทาง)', value: 'prefix' },
        { label: 'Regex (ใช้ $1, $2 ในปลายทางได้)', value: 'regex' },
      ],
    },
    {
      name: 'to',
      label: 'URL ปลายทาง',
      type: 'text',
      admin: {
        description: 'เช่น /news/12345 หรือ https://… ไม่ต้องใส่ถ้าเป็น 410',
        condition: (data) => data?.type !== '410',
      },
      validate: (value: unknown, { siblingData }: { siblingData: { type?: string } }) =>
        siblingData?.type === '410' || (typeof value === 'string' && value.trim() !== '') || 'ใส่ URL ปลายทาง',
    },
    {
      name: 'type',
      label: 'ประเภท',
      type: 'select',
      required: true,
      defaultValue: '301',
      options: [
        { label: '301 ย้ายถาวร', value: '301' },
        { label: '302 ย้ายชั่วคราว', value: '302' },
        { label: '307 ย้ายชั่วคราว (คง method)', value: '307' },
        { label: '410 ลบถาวร (Gone)', value: '410' },
      ],
    },
    { name: 'enabled', label: 'เปิดใช้งาน', type: 'checkbox', defaultValue: true, index: true },
    { name: 'note', label: 'หมายเหตุ', type: 'textarea' },
    {
      name: 'hits',
      label: 'จำนวนครั้งที่ใช้',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'lastHitAt',
      label: 'ใช้ล่าสุด',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
  ],
  endpoints: [
    {
      // The website reports hits in batches: { hits: { [id]: count } }.
      path: '/hits',
      method: 'post',
      handler: async (req: PayloadRequest) => {
        if (!fromWebsite(req)) return Response.json({ ok: false }, { status: 401 })
        const body = (await readJson(req)) as { hits?: Record<string, number> } | null
        const entries = Object.entries(body?.hits ?? {})
          .map(([id, n]) => [Number(id), Math.min(Math.max(Math.floor(Number(n)), 0), 1_000_000)] as const)
          .filter(([id, n]) => Number.isInteger(id) && id > 0 && n > 0)
          .slice(0, 200)
        const now = new Date().toISOString()
        for (const [id, n] of entries) {
          await req.payload.db.drizzle.run(
            sql`UPDATE redirects SET hits = COALESCE(hits, 0) + ${n}, last_hit_at = ${now} WHERE id = ${id}`,
          )
        }
        return Response.json({ ok: true, updated: entries.length })
      },
    },
  ],
}
