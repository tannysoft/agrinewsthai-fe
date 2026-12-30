import type { CollectionConfig } from 'payload'
import { isStaff, isEditorOrAdmin } from '../access'
import { slugFrom } from '../lib/slug'
import { revalidateAfterChange, revalidateAfterDelete } from '../hooks/revalidate'
import { uniqueSlug } from '../hooks/unique-slug'
import { clearDocCache } from '../endpoints/clear-cache'

/** WordPress `post_tag`. Page: /tag/{slug}. */
export const Tags: CollectionConfig = {
  slug: 'tags',
  labels: { singular: 'แท็ก', plural: 'แท็ก' },
  admin: {
    components: { edit: { beforeDocumentControls: ['/components/admin/ClearCache#ClearCacheButton'] } },
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'postCount'],
    group: 'เนื้อหา',
    listSearchableFields: ['name', 'slug'],
  },
  // Tag lists (most-used first) and the tag sitemap: covers the whole ORDER BY.
  indexes: [{ fields: ['postCount', 'createdAt'] }],
  access: {
    read: () => true,
    // Authors add tags while writing.
    create: isStaff,
    update: isEditorOrAdmin,
    delete: isEditorOrAdmin,
  },
  endpoints: [clearDocCache('tags')],
  hooks: {
    // The slug comes from the name, so the message belongs there.
    beforeValidate: [uniqueSlug('tags', 'แท็ก', 'name', 'name')],
    afterChange: [revalidateAfterChange('tags')],
    afterDelete: [revalidateAfterDelete('tags')],
  },
  fields: [
    { name: 'name', label: 'ชื่อ', type: 'text', required: true, index: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { position: 'sidebar' },
      hooks: { beforeValidate: [slugFrom('name')] },
    },
    { name: 'description', label: 'คำอธิบาย', type: 'textarea' },
    {
      name: 'postCount',
      label: 'จำนวนบทความ',
      type: 'number',
      defaultValue: 0,
      index: true,
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'นับอัตโนมัติเมื่อบันทึกบทความ ใช้เรียงแท็กยอดนิยมและซ่อนแท็กว่าง',
      },
    },
  ],
}
