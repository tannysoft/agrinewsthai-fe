/**
 * Copy the live CMS database (SRC, only ever read) into a new D1 (DST).
 *
 *   node scripts/move-d1/copy.mjs plan     # tables, order, sizes
 *   node scripts/move-d1/copy.mjs copy     # schema + rows; safe to re-run (skips rows already there)
 *   node scripts/move-d1/copy.mjs indexes  # after the rows
 *   node scripts/move-d1/copy.mjs delta    # bring DST up to date: changed, new and deleted rows
 *   node scripts/move-d1/copy.mjs verify   # compare both sides
 *
 * Reads small pages, so the live site keeps working (`wrangler d1 export`
 * blocks the database). Rows go through memory only: nothing is written to
 * disk or printed, because `users` holds password hashes.
 */
import { getPlatformProxy } from 'wrangler'
import { fileURLToPath } from 'node:url'

const mode = process.argv[2] ?? 'plan'
const only = process.argv[3]?.split(',')
const { env, dispose } = await getPlatformProxy({ configPath: fileURLToPath(new URL('./wrangler.jsonc', import.meta.url)), persist: false })
const { SRC, DST } = env
const q = (s) => `"${s.replaceAll('"', '""')}"`
const retry = async (f, n = 5) => {
  for (let i = 1; ; i++)
    try { return await f() } catch (e) {
      if (i >= n || /constraint|syntax|no such/i.test(e.message)) throw e
      await new Promise((r) => setTimeout(r, 1000 * i))
    }
}
const all = async (db, sql, ...b) => (await retry(() => db.prepare(sql).bind(...b).all())).results

const objects = await all(SRC, `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`)
const tables = []
for (const t of objects.filter((o) => o.type === 'table')) {
  const cols = await all(SRC, `SELECT name, type, pk FROM pragma_table_info(?)`, t.name)
  const fks = await all(SRC, `SELECT DISTINCT "table" AS t FROM pragma_foreign_key_list(?)`, t.name)
  const [r] = await all(SRC, `SELECT count(*) n, min(rowid) lo, max(rowid) hi FROM ${q(t.name)}`)
  tables.push({ ...t, cols: cols.map((c) => c.name), types: cols, parents: fks.map((f) => f.t).filter((p) => p !== t.name), ...r })
}
// Parents before children: D1 enforces foreign keys.
const order = []
while (order.length < tables.length) {
  const next = tables.filter((t) => !order.includes(t) && t.parents.every((p) => order.some((o) => o.name === p)))
  if (!next.length) throw new Error('foreign key cycle: ' + tables.filter((t) => !order.includes(t)).map((t) => t.name))
  order.push(...next)
}
const todo = order.filter((t) => !only || only.includes(t.name))

if (mode === 'plan') {
  for (const t of todo) console.log(t.name, t.n, `rowid ${t.lo}-${t.hi}`, /AUTOINCREMENT/i.test(t.sql) ? 'autoinc' : '', t.types.filter((c) => /blob/i.test(c.type)).map((c) => 'BLOB ' + c.name).join(' '), 'after', t.parents.join(',') || '-')
  console.log('indexes', objects.filter((o) => o.type === 'index').length, 'other', objects.filter((o) => !['index', 'table'].includes(o.type)).map((o) => o.name).join())
}

if (mode === 'copy') {
  const have = new Set((await all(DST, `SELECT name FROM sqlite_master WHERE type='table'`)).map((r) => r.name))
  for (const t of order) if (!have.has(t.name)) await retry(() => DST.prepare(t.sql).run())
  for (const t of todo) {
    if (!t.n) continue
    const big = /content|version/.test(t.cols.join()) && !/_rels$/.test(t.name)
    const page = big ? 40 : 1500
    const names = t.cols.map(q).join(', ')
    const pick = t.cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')
    const insert = `INSERT OR IGNORE INTO ${q(t.name)} (rowid, ${names}) SELECT json_extract(value, '$[${t.cols.length}]'), ${pick} FROM json_each(?) ORDER BY 1`
    const started = Date.now()
    let copied = 0
    // Split the id range between workers; each walks its part by rowid.
    const W = t.n < 2000 || t.cols.includes('parent_id') === false && t.sql.includes(`REFERENCES \`${t.name}\``) ? 1 : 6
    const cuts = W === 1 ? [] : (await all(SRC, `SELECT r FROM (SELECT rowid r, ntile(${W}) OVER (ORDER BY rowid) b FROM ${q(t.name)}) GROUP BY b HAVING r = min(r) ORDER BY r`)).map((x) => x.r).slice(1)
    const from = [t.lo - 1, ...cuts.map((c) => c - 1)]
    const to = [...cuts.map((c) => c - 1), t.hi]
    await Promise.all(from.map(async (lo, w) => {
      let at = lo
      for (;;) {
        const rows = await all(SRC, `SELECT rowid AS __r, ${names} FROM ${q(t.name)} WHERE rowid > ? AND rowid <= ? ORDER BY rowid LIMIT ${page}`, at, to[w])
        if (!rows.length) break
        const parts = [[]]
        let size = 0
        for (const r of rows) {
          const j = JSON.stringify([...t.cols.map((c) => r[c]), r.__r])
          const b = Buffer.byteLength(j)
          if (size + b > 900_000 && parts.at(-1).length) { parts.push([]); size = 0 }
          parts.at(-1).push(j)
          size += b
        }
        for (const p of parts) await retry(() => DST.prepare(insert).bind(`[${p.join(',')}]`).run())
        copied += rows.length
        at = rows.at(-1).__r
      }
    }))
    console.log(`${t.name}: ${copied}/${t.n} in ${Math.round((Date.now() - started) / 1000)}s`)
  }
}

if (mode === 'delta') {
  // Compare every row by id. Story bodies are compared by length (an edit also
  // moves updated_at); every other column by value.
  const long = (c) => /(^|_)content$/.test(c)
  const rowsOf = async (db, t) => {
    const cols = t.cols.map((c) => (long(c) ? `length(CAST(${q(c)} AS BLOB)) AS ${q(c)}` : q(c))).join(', ')
    const out = new Map()
    let at = null
    for (;;) {
      const page = await all(db, `SELECT ${cols} FROM ${q(t.name)} ${at === null ? '' : 'WHERE id > ?'} ORDER BY id LIMIT 3000`, ...(at === null ? [] : [at]))
      for (const r of page) out.set(r.id, JSON.stringify(t.cols.map((c) => r[c])))
      if (page.length < 3000) return out
      at = page.at(-1).id
    }
  }
  const queue = [...todo]
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let t; (t = queue.shift()); ) {
      const [a, b] = await Promise.all([rowsOf(SRC, t), rowsOf(DST, t)])
      t.gone = [...b.keys()].filter((id) => !a.has(id))
      t.put = [...a.keys()].filter((id) => a.get(id) !== b.get(id))
    }
  }))
  // Children first, so no delete is refused. A cascade can only remove rows the
  // source no longer has either.
  for (const t of [...todo].reverse())
    for (let i = 0; i < t.gone.length; i += 500)
      await retry(() => DST.prepare(`DELETE FROM ${q(t.name)} WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(t.gone.slice(i, i + 500))).run())
  // Upsert, never delete + insert: deleting a parent would take its children along.
  for (const t of todo) {
    const pick = t.cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')
    const set = t.cols.filter((c) => c !== 'id').map((c) => `${q(c)} = excluded.${q(c)}`).join(', ')
    const upsert = `INSERT INTO ${q(t.name)} (${t.cols.map(q).join(', ')}) SELECT ${pick} FROM json_each(?) WHERE true ON CONFLICT (id) DO UPDATE SET ${set}`
    const step = t.cols.some(long) ? 5 : 500
    for (let i = 0; i < t.put.length; i += step) {
      const rows = await all(SRC, `SELECT ${t.cols.map(q).join(', ')} FROM ${q(t.name)} WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id`, JSON.stringify(t.put.slice(i, i + step)))
      if (rows.length) await retry(() => DST.prepare(upsert).bind(JSON.stringify(rows.map((r) => t.cols.map((c) => r[c])))).run())
    }
    if (t.put.length || t.gone.length) console.log(`${t.name}: ${t.put.length} new or changed, ${t.gone.length} deleted`)
  }
  console.log('delta done')
}

if (mode === 'indexes') {
  const have = new Set((await all(DST, `SELECT name FROM sqlite_master WHERE type='index'`)).map((r) => r.name))
  for (const o of objects.filter((o) => o.type !== 'table' && !have.has(o.name))) await retry(() => DST.prepare(o.sql).run())
  await retry(() => DST.prepare('PRAGMA optimize').run())
  console.log('indexes done')
}

if (mode === 'verify') {
  let bad = 0
  for (const t of todo) {
    const sums = t.cols.map((c, i) => `total(length(CAST(${q(c)} AS BLOB))) l${i}, count(${q(c)}) c${i}`)
    const res = [[], []]
    for (let i = 0; i < sums.length; i += 20) {
      const sql = `SELECT count(*) n, total(id) s, ${sums.slice(i, i + 20).join(', ')} FROM ${q(t.name)}`
      const [a, b] = await Promise.all([all(SRC, sql), all(DST, sql)])
      res[0].push(a[0]); res[1].push(b[0])
    }
    const same = JSON.stringify(res[0]) === JSON.stringify(res[1])
    if (!same) bad++
    console.log(same ? 'OK  ' : 'DIFF', t.name, res[0][0].n, res[1][0].n)
  }
  const fk = await all(DST, 'PRAGMA foreign_key_check')
  const idx = async (db) => (await all(db, `SELECT count(*) n FROM sqlite_master WHERE type='index'`))[0].n
  console.log('foreign key errors', fk.length, '| indexes', await idx(SRC), await idx(DST), '| tables differing', bad)
}
await dispose()
process.exit(0)
