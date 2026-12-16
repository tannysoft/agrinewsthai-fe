import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

/**
 * Every story list counts published posts (`_status = 'published' AND
 * published_at <= now`). With only single-column indexes that count read each
 * full row (story HTML included) — ~130 ms a time, enough to overload D1 once
 * crawlers arrived. This covering index answers it from the index alone.
 * The second one covers the category/tag joins of story lists.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`posts_status_published_idx\` ON \`posts\` (\`_status\`, \`published_at\`);`)
  await db.run(sql`CREATE INDEX IF NOT EXISTS \`posts_rels_parent_path_rel_idx\` ON \`posts_rels\` (\`parent_id\`, \`path\`, \`categories_id\`, \`tags_id\`);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX IF EXISTS \`posts_status_published_idx\`;`)
  await db.run(sql`DROP INDEX IF EXISTS \`posts_rels_parent_path_rel_idx\`;`)
}
