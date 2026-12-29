import type { CollectionConfig } from 'payload'
import { ownPostsOrEditor, publishedOrStaff, isStaff } from '../access'
import { articleEditor } from '../lib/editor'
import { slugFrom } from '../lib/slug'
import { WEB_URL } from '../lib/env'
import { renderContentHtml } from '../hooks/content-html'
import { revalidateAfterChange, revalidateAfterDelete } from '../hooks/revalidate'
import { clearDocCache } from '../endpoints/clear-cache'
import { rememberLiveDoc } from '../hooks/live-doc'
import { updateTagCounts, updateTagCountsOnDelete } from '../hooks/tag-counts'

/**
 * News stories and articles (WordPress `post`). Imported stories keep their
 * WordPress post id as the document id, so URLs stay /{category}/{id}.
 */
export const Posts: CollectionConfig = {
  slug: 'posts',
  labels: { singular: 'ข่าว / บทความ', plural: 'ข่าว / บทความ' },
  admin: {
    useAsTitle: 'title',
    components: { edit: { beforeDocumentControls: ['/components/admin/ClearCache#ClearCacheButton'] } },
    defaultColumns: ['featuredImage', 'title', 'primaryCategory', 'author', 'publishedAt', '_status'],
    group: 'เนื้อหา',
    listSearchableFields: ['title', 'slug'],
    // Opens the story on the website in draft mode (apps/web/src/app/api/preview).
    preview: (doc) =>
      process.env.PREVIEW_SECRET
        ? `${WEB_URL}/api/preview?id=${doc.id}&secret=${encodeURIComponent(process.env.PREVIEW_SECRET)}`
        : `${WEB_URL}/news/${doc.id}`,
  },
  defaultSort: '-publishedAt',
  // Story lists and sitemaps: published stories, newest first (published, then created).
  // Covers the whole ORDER BY, so OFFSET pages need no sort of the full table.
  indexes: [{ fields: ['_status', 'publishedAt', 'createdAt'] }],
  access: {
    read: publishedOrStaff,
    create: isStaff,
    update: ownPostsOrEditor,
    delete: ownPostsOrEditor,
  },
  versions: {
    // Autosave hides the Save draft button by default; editors want both.
    drafts: { autosave: { interval: 3000, showSaveDraftButton: true } },
    maxPerDoc: 25,
  },
  endpoints: [clearDocCache('posts')],
  hooks: {
    beforeChange: [
      rememberLiveDoc,
      renderContentHtml,
      ({ data, originalDoc, req, operation }) => {
        // Partial updates (bulk publish/edit, PATCH) don't resend every field:
        // fall back to the stored values before filling defaults.
        if (!data.publishedAt && !originalDoc?.publishedAt && data._status === 'published')
          data.publishedAt = new Date().toISOString()
        if (operation === 'create' && !data.author && req.user) data.author = req.user.id
        // The first category is the primary one unless an editor picked another.
        const primary = data.primaryCategory ?? originalDoc?.primaryCategory
        const categories = (data.categories ?? originalDoc?.categories) as unknown[] | undefined
        if (!primary && Array.isArray(categories) && categories.length) data.primaryCategory = categories[0]
        return data
      },
    ],
    afterChange: [updateTagCounts, revalidateAfterChange('posts')],
    afterDelete: [updateTagCountsOnDelete, revalidateAfterDelete('posts')],
  },
  fields: [
    {
      name: 'title',
      label: 'หัวข้อข่าว',
      type: 'text',
      required: true,
      // The cover is the first list column; keep the title clickable too.
      admin: { components: { Cell: '/components/admin/CoverCell#TitleCell' } },
    },
    {
      name: 'featuredImage',
      label: 'ภาพหน้าปก',
      type: 'upload',
      relationTo: 'media',
      admin: { components: { Cell: '/components/admin/CoverCell#CoverCell' } },
    },
    { name: 'content', label: 'เนื้อหา', type: 'richText', editor: articleEditor },
    {
      name: 'excerpt',
      label: 'เกริ่นนำ / สรุปย่อ',
      type: 'textarea',
      admin: { description: 'แสดงในรายการข่าวและใช้เป็นคำอธิบายเมื่อไม่ได้กรอก SEO' },
    },
    // Rendered body for the website; rebuilt from `content` on every save.
    { name: 'contentHtml', type: 'textarea', admin: { hidden: true } },
    {
      name: 'slug',
      type: 'text',
      index: true,
      admin: { position: 'sidebar', description: 'ไม่ได้ใช้ใน URL (URL ใช้หมวดหมู่และเลขบทความ)' },
      hooks: { beforeValidate: [slugFrom('title')] },
    },
    {
      name: 'publishedAt',
      label: 'วันที่เผยแพร่',
      type: 'date',
      index: true,
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy HH:mm' },
        description: 'ตั้งเป็นเวลาในอนาคตเพื่อตั้งเวลาเผยแพร่',
      },
    },
    {
      name: 'categories',
      label: 'หมวดหมู่',
      type: 'relationship',
      relationTo: 'categories',
      hasMany: true,
      required: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'primaryCategory',
      label: 'หมวดหลัก (ใช้ใน URL)',
      type: 'relationship',
      relationTo: 'categories',
      index: true,
      admin: { position: 'sidebar', description: 'เว้นว่าง = ใช้หมวดแรก' },
    },
    {
      name: 'tags',
      label: 'แท็ก',
      type: 'relationship',
      relationTo: 'tags',
      hasMany: true,
      admin: { position: 'sidebar' },
    },
    { name: 'author', label: 'ผู้เขียน', type: 'relationship', relationTo: 'users', admin: { position: 'sidebar' } },
    {
      name: 'sticky',
      label: 'ปักหมุด',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
    {
      name: 'format',
      label: 'รูปแบบ',
      type: 'select',
      defaultValue: 'standard',
      options: [
        { label: 'มาตรฐาน', value: 'standard' },
        { label: 'วิดีโอ', value: 'video' },
        { label: 'แกลเลอรี', value: 'gallery' },
      ],
      admin: { position: 'sidebar' },
    },
  ],
}
