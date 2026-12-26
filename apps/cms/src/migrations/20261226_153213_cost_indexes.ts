import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Indexes covering the whole ORDER BY of story and tag lists
 * (collection `indexes` in Posts.ts and Tags.ts).
 *
 * Lists sort by `published_at desc, created_at desc` (tags: `post_count desc,
 * created_at desc`). With an index on the first column only, SQLite sorted
 * every matching row in a temp B-tree, running the `posts_rels` subquery for
 * each one, including the rows an OFFSET skips: a sitemap page at offset
 * 15,000 read ~340k rows. These indexes return rows already in order, so
 * skipped rows cost one index step each.
 *
 * `posts_status_published_idx` (_status, published_at) is a prefix of the new
 * posts index, which answers the same counts, so it goes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`_status_publishedAt_createdAt_idx\` ON \`posts\` (\`_status\`,\`published_at\`,\`created_at\`);`)
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`version__status_version_publishedAt_version_createdAt_idx\` ON \`_posts_v\` (\`version__status\`,\`version_published_at\`,\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`postCount_createdAt_idx\` ON \`tags\` (\`post_count\`,\`created_at\`);`)
  await db.run(sql`DROP INDEX IF EXISTS \`posts_status_published_idx\`;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`posts_status_published_idx\` ON \`posts\` (\`_status\`, \`published_at\`);`)
  await db.run(sql`DROP INDEX IF EXISTS \`_status_publishedAt_createdAt_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`version__status_version_publishedAt_version_createdAt_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`postCount_createdAt_idx\`;`)
}
