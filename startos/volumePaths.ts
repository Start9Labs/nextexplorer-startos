import { SubContainer } from '@start9labs/start-sdk'
import { databaseFile, volumePath } from './utils'

/**
 * What NextExplorer's database records against one top-level name.
 *
 * Logical paths start with the name; only administrators' rows and `volume`
 * shares use it, since other accounts reach a volume through their own label.
 * Absolute paths start with the volume's mountpoint. A move skips paths
 * already under its destination, so `moveRoot` into a child of itself is
 * idempotent.
 */
export type PathOp =
  | { op: 'move'; from: string; to: string }
  | { op: 'forget'; name: string }
  | { op: 'moveRoot'; from: string; to: string }

// Runs in the NextExplorer image, where better-sqlite3 is installed, while the app is stopped.
const script = `
const fs = require('fs')
const [file, ops] = [process.argv[1], JSON.parse(process.argv[2])]
if (!fs.existsSync(file)) process.exit(0)
const Database = require('/app/node_modules/better-sqlite3')
const db = new Database(file)
db.pragma('foreign_keys = ON')
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)
const under = (col) => \`(\${col} = ? OR (\${col} >= ? AND \${col} < ?))\`
const range = (p) => [p, p + '/', p + '0']
const admins = "user_id IN (SELECT id FROM users WHERE EXISTS (SELECT 1 FROM json_each(users.roles) WHERE value = 'admin'))"
const logical = [
  ['favorites', 'path', admins],
  ['recent_destinations', 'path', admins],
  ['folder_preferences', 'path', admins],
  ['shares', 'source_path', "source_space = 'volume'"],
].filter(([t]) => has(t))
const absolute = [
  ['user_volumes', 'path'],
  ['trash_zones', 'root'],
  ['trash_items', 'original_path'],
].filter(([t]) => has(t))
const rename = (col, from) => \`\${col} = ? || substr(\${col}, \${[...from].length + 1})\`
const moveRules = (match, edit) => {
  if (!has('system_settings')) return
  const row = db.prepare("SELECT value FROM system_settings WHERE category = 'system' AND key = 'access'").get()
  if (!row) return
  const access = JSON.parse(row.value)
  if (!Array.isArray(access.rules)) return
  const trim = (p) => String(p ?? '').replace(/^[\\\\/]+|[\\\\/]+$/g, '')
  access.rules = access.rules.flatMap((r) => {
    const p = trim(r.path)
    return match(p) ? edit(r, p) : [r]
  })
  db.prepare("UPDATE system_settings SET value = ? WHERE category = 'system' AND key = 'access'").run(JSON.stringify(access))
}
const inside = (name) => (p) => p === name || p.startsWith(name + '/')
const moveAbsolute = (from, to) => {
  for (const [t, c] of absolute)
    db.prepare(\`UPDATE OR REPLACE \${t} SET \${rename(c, from)} WHERE \${under(c)} AND NOT \${under(c)}\`).run(to, ...range(from), ...range(to))
}
db.transaction(() => {
  for (const o of ops) {
    if (o.op === 'moveRoot') moveAbsolute(o.from, o.to)
    if (o.op === 'move') {
      for (const [t, c, scope] of logical)
        db.prepare(\`UPDATE OR REPLACE \${t} SET \${rename(c, o.from)} WHERE \${scope} AND \${under(c)}\`).run(o.to, ...range(o.from))
      moveAbsolute(o.fromPath, o.toPath)
      moveRules(inside(o.from), (r, p) => [{ ...r, path: o.to + p.slice(o.from.length) }])
    }
    if (o.op === 'forget') {
      for (const [t, c, scope] of logical)
        db.prepare(\`DELETE FROM \${t} WHERE \${scope} AND \${under(c)}\`).run(...range(o.name))
      if (has('user_volumes'))
        db.prepare(\`DELETE FROM user_volumes WHERE \${under('path')}\`).run(...range(o.path))
      moveRules(inside(o.name), () => [])
    }
  }
})()
`

const withPaths = (op: PathOp) =>
  op.op === 'move'
    ? { ...op, fromPath: volumePath(op.from), toPath: volumePath(op.to) }
    : op.op === 'forget'
      ? { ...op, path: volumePath(op.name) }
      : op

/** Applies the ops in one transaction. Does nothing before NextExplorer has created its database. */
export const rewritePaths = async (
  subcontainer: Pick<SubContainer<any>, 'execFail'>,
  ops: PathOp[],
) => {
  if (!ops.length) return
  await subcontainer.execFail(
    ['node', '-e', script, databaseFile, JSON.stringify(ops.map(withPaths))],
    { user: 'root', timeout: null },
  )
}

/**
 * The ops that carry the database from the names it last recorded to the
 * names now mounted, both keyed by volume ID.
 *
 * Renames pass through a hidden name first, so two volumes can swap names.
 */
export const pathOps = (
  recorded: Record<string, string>,
  current: Record<string, string>,
): PathOp[] => {
  const renamed = Object.keys(current).filter(
    (id) => id in recorded && recorded[id] !== current[id],
  )
  const parked = (id: string) => `.startos-${id}`
  return [
    ...Object.keys(recorded)
      .filter((id) => !(id in current))
      .map((id) => ({ op: 'forget' as const, name: recorded[id] })),
    ...renamed.map((id) => ({
      op: 'move' as const,
      from: recorded[id],
      to: parked(id),
    })),
    ...renamed.map((id) => ({
      op: 'move' as const,
      from: parked(id),
      to: current[id],
    })),
  ]
}
