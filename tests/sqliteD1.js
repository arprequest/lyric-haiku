import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

/** An in-memory SQLite database with the parts of the D1 API the site uses. */
export function sqliteD1({ schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8') } = {}) {
  const db = new DatabaseSync(':memory:')
  db.exec(schema)
  const prepare = (sql, params = []) => ({
    bind: (...values) => prepare(sql, values),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => db.prepare(sql).run(...params),
  })
  return { prepare }
}
