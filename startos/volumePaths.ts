import { SubContainer } from '@start9labs/start-sdk'
import { cachePath, databaseFile, volumeRoot } from './utils'

type VolumeDatabase = Pick<SubContainer<any>, 'execFail'>
type VolumeNames = Record<string, string | null>

type Change =
  | { op: 'moveRoot'; from: string }
  | { op: 'reconcile'; names: VolumeNames; indexFile: string }

// Runs in the NextExplorer image, where better-sqlite3 is installed, while the app is stopped.
const script = `
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const [file, root, change] = [process.argv[1], process.argv[2], JSON.parse(process.argv[3])]
if (!fs.existsSync(file) && (change.op === 'moveRoot' || !Object.keys(change.names).length)) process.exit(0)
const Database = require('/app/node_modules/better-sqlite3')
const db = new Database(file)
db.pragma('foreign_keys = ON')
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)
const under = (col) => \`(\${col} = ? OR (\${col} >= ? AND \${col} < ?))\`
const range = (p) => [p, p + '/', p + '0']
const admins = "SELECT id FROM users WHERE EXISTS (SELECT 1 FROM json_each(users.roles) WHERE value = 'admin')"
const logical = ['favorites', 'recent_destinations', 'folder_preferences'].filter(has)
const absolute = [
  ['user_volumes', 'path'],
  ['trash_zones', 'root'],
  ['trash_items', 'original_path'],
  ['trash_items', 'restore_path'],
].filter(([t]) => has(t))
const shareSources = [
  ['shares', 'source_space', 'source_path', (value) => 'source_path = ' + value],
  ['trash_shares', "json_extract(share_row, '$.source_space')", "json_extract(share_row, '$.source_path')",
    (value) => "share_row = json_set(share_row, '$.source_path', " + value + ")"],
].filter(([t]) => has(t))
const destination = (col, from) => \`? || substr(\${col}, \${[...from].length + 1})\`
const moveAbsolute = (from, to) => {
  for (const [t, c] of absolute)
    db.prepare(\`UPDATE \${t} SET \${c} = \${destination(c, from)} WHERE \${under(c)}\`).run(to, ...range(from))
}
const forgetShares = (space, name) => {
  for (const [t, s, p] of shareSources)
    db.prepare(\`DELETE FROM \${t} WHERE \${s} = ? AND \${under(p)}\`).run(space, ...range(name))
}
const mountPath = (name) => root + '/' + name
const move = (from, to) => {
  for (const t of logical)
    db.prepare(\`UPDATE \${t} SET path = \${destination('path', from)} WHERE user_id IN (\${admins}) AND \${under('path')}\`).run(to, ...range(from))
  for (const [t, s, p, set] of shareSources)
    db.prepare(\`UPDATE \${t} SET \${set(destination(p, from))} WHERE \${s} = 'volume' AND \${under(p)}\`).run(to, ...range(from))
  if (has('trash_items')) {
    db.prepare(\`UPDATE trash_items SET logical_path = \${destination('logical_path', from)} WHERE space = 'volume' AND deleted_by IN (\${admins}) AND \${under('logical_path')}\`).run(to, ...range(from))
  }
  moveAbsolute(mountPath(from), mountPath(to))
}
const forgetAssignments = (where, ...args) => {
  if (!has('user_volumes')) return
  for (const { id } of db.prepare(\`SELECT id FROM user_volumes WHERE \${where}\`).all(...args))
    forgetShares('user_volume', id)
  db.prepare(\`DELETE FROM user_volumes WHERE \${where}\`).run(...args)
}
// An incoming volume must not inherit a different volume's shares or assignments.
const forgetBindings = (name) => {
  for (const t of logical)
    db.prepare(\`DELETE FROM \${t} WHERE user_id IN (\${admins}) AND \${under('path')}\`).run(...range(name))
  forgetShares('volume', name)
  forgetAssignments(under('path'), ...range(mountPath(name)))
}
const updateSetting = (key, edit) => {
  if (!has('system_settings')) return
  const row = db.prepare("SELECT value FROM system_settings WHERE category = 'system' AND key = ?").get(key)
  if (!row) return
  const value = JSON.parse(row.value)
  const updated = edit(value)
  if (updated) db.prepare("UPDATE system_settings SET value = ? WHERE category = 'system' AND key = ?").run(JSON.stringify(updated), key)
}
const moveSettings = (departures) => {
  const split = (p) => {
    const clean = String(p ?? '').replace(/^[\\\\/]+|[\\\\/]+$/g, '')
    const name = clean.split('/')[0]
    return [name, clean.slice(name.length)]
  }
  const labels = new Set(has('user_volumes') ? db.prepare('SELECT DISTINCT label FROM user_volumes').pluck().all() : [])
  updateSetting('access', (value) => {
    if (!Array.isArray(value?.rules)) return false
    const first = (rule) => split(rule.path)[0]
    const destinations = new Set([...departures.values()].filter(Boolean))
    const kept = value.rules.filter((rule) => !departures.has(first(rule)) || labels.has(first(rule)))
    const contested = new Set([...kept.map(first), ...labels].filter((name) => destinations.has(name)))
    const copies = value.rules.filter((rule) => departures.has(first(rule))).flatMap((rule) => {
      const [name, suffix] = split(rule.path)
      const to = departures.get(name)
      if (!to || (contested.has(to) && (rule.permissions ?? 'rw') === 'rw')) return []
      return [{ ...rule, id: labels.has(name) ? randomUUID() : rule.id, path: to + suffix }]
    })
    const copiedReadOnlyNames = new Set(
      copies.filter((rule) => rule.permissions === 'ro').map(first).filter((name) => contested.has(name))
    )
    // NextExplorer stops at the first matching rule.
    const hideFirst = (rule) =>
      rule.permissions === 'hidden' && copiedReadOnlyNames.has(first(rule))
    const rules = [...copies, ...kept]
    return {
      ...value,
      rules: [...rules.filter(hideFirst), ...rules.filter((rule) => !hideFirst(rule))],
    }
  })
  for (const key of ['searchIndex', 'folderSize']) {
    updateSetting(key, (value) => Array.isArray(value?.excludedPaths) && {
      ...value,
      excludedPaths: value.excludedPaths.flatMap((p) => {
        const [name, suffix] = split(p)
        if (!departures.has(name)) return [p]
        const to = departures.get(name)
        return to ? [to + suffix] : []
      }),
    })
  }
}
const reconcile = (recorded, names) => {
  const current = Object.fromEntries(Object.entries(names).map(([id, name]) => [id, name ?? '.startos-' + id]))
  const departed = Object.entries(recorded).filter(([id, name]) => current[id] !== name)
  const arrived = Object.entries(current).filter(([id, name]) => recorded[id] !== name)
  if (!departed.length && !arrived.length) return
  const temp = (id) => '.startos-moving-' + id
  for (const [id, name] of departed) {
    if (id in current) move(name, temp(id))
    else forgetBindings(name)
  }
  for (const [, name] of arrived) forgetBindings(name)
  for (const [id, name] of arrived) {
    if (id in recorded) move(temp(id), name)
  }
  moveSettings(new Map(departed.map(([id, name]) => [name, current[id]])))
  for (const suffix of ['', '-wal', '-shm', '-journal']) fs.rmSync(change.indexFile + suffix, { force: true })
  return current
}
db.transaction(() => {
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)')
  const read = db.prepare('SELECT value FROM meta WHERE key = ?').pluck()
  const write = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
  if (change.op === 'moveRoot') {
    const key = 'startos:volume-root-v1'
    if (read.get(key)) return
    const parked = 'startos-volume-root-' + randomUUID()
    moveAbsolute(change.from, parked)
    moveAbsolute(parked, root)
    // Legacy assignments must not cover the shared-volume root.
    forgetAssignments("path = ? OR path = '/' OR instr(?, path || '/') = 1", root, root)
    write.run(key, root)
  } else {
    const key = 'startos:volume-names'
    const current = reconcile(JSON.parse(read.get(key) ?? '{}'), change.names)
    if (current) write.run(key, JSON.stringify(current))
  }
})()
db.close()
`

const apply = async (subcontainer: VolumeDatabase, change: Change) => {
  await subcontainer.execFail(
    ['node', '-e', script, databaseFile, volumeRoot, JSON.stringify(change)],
    { user: 'root', timeout: null },
  )
}

export const migrateVolumeRoot = (subcontainer: VolumeDatabase, from: string) =>
  apply(subcontainer, { op: 'moveRoot', from })

/** Commits both path changes and volume identities together. Null names remain unmounted. */
export const reconcileVolumePaths = (
  subcontainer: VolumeDatabase,
  names: VolumeNames,
) =>
  apply(subcontainer, {
    op: 'reconcile',
    names,
    indexFile: `${cachePath}/index.db`,
  })
