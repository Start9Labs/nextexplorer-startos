import { chown, mkdir, readdir } from 'node:fs/promises'
import { T } from '@start9labs/start-sdk'
import { i18n } from './i18n'
import { sdk } from './sdk'

export const uiPort = 3000
// NextExplorer's VOLUME_ROOT. Each entry is a mount: a location or a shared volume.
export const volumeRoot = '/mnt/volumes'
// The whole `data` volume, in subcontainers that never mount a shared volume.
export const dataPath = '/data'
export const configPath = '/config'
export const cachePath = '/cache'
export const databaseFile = `${configPath}/app.db`

export const defaultLocation = 'Files'
export const importLocation = 'FileBrowser'
export const usersDir = '_users'
export const importMountpoint = '/import'

export const adminEmail = 'admin@nextexplorer.local'

export const randomPassword = {
  charset: 'a-z,A-Z,1-9',
  len: 22,
}

export const volumePath = (name: string) => `${volumeRoot}/${name}`

export const configMounts = sdk.Mounts.of().mountVolume({
  volume: sdk.volumes.config,
  subpath: null,
  mountpoint: configPath,
  readonly: false,
})

const packageMounts = configMounts.mountVolume({
  volume: sdk.volumes.cache,
  subpath: null,
  mountpoint: cachePath,
  readonly: false,
})

export const dataMounts = sdk.Mounts.of().mountVolume({
  volume: sdk.volumes.data,
  subpath: null,
  mountpoint: dataPath,
  readonly: false,
})

// Bound one by one so that shared volumes mount beside them without a mountpoint inside `data`.
export const appMounts = (locations: string[]) =>
  [usersDir, ...locations].reduce(
    (mounts, name) =>
      mounts.mountVolume({
        volume: sdk.volumes.data,
        subpath: name,
        mountpoint: volumePath(name),
        readonly: false,
      }),
    packageMounts,
  )

// `personal`, `share` and `volumes` are path prefixes NextExplorer routes before it looks at a location.
const reservedNames = [usersDir, 'personal', 'share', 'volumes']

const isReserved = (name: string) =>
  reservedNames.includes(name.toLowerCase()) || name === 'thumbs.db'

export const locationNamePattern = {
  regex: String.raw`^[^./\\][^/\\]*$`,
  description: i18n('Cannot start with a dot or contain a slash or backslash'),
}

const locationNameRegex = new RegExp(locationNamePattern.regex)
const unusableName = (name: string) =>
  !locationNameRegex.test(name) || Buffer.byteLength(name) > 255

export const listLocations = async () =>
  (await readdir(sdk.volumes.data.path, { withFileTypes: true }))
    .filter(
      (e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== usersDir,
    )
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b))

export const makeLocation = async (name: string) => {
  const path = sdk.volumes.data.subpath(name)
  await mkdir(path)
  await chown(path, 1000, 1000)
}

// The locations to bind, creating Files on a volume that has none.
export const prepareLocations = async (sharedNames: string[]) => {
  await mkdir(sdk.volumes.data.subpath(usersDir), { recursive: true })
  const locations = await listLocations()
  if (locations.length) return locations
  const taken = new Set([
    ...sharedNames,
    ...(await readdir(sdk.volumes.data.path)),
  ])
  let name = defaultLocation
  for (let suffix = 2; taken.has(name); suffix++) {
    name = `${defaultLocation} (${suffix})`
  }
  await makeLocation(name)
  return [name]
}

export const checkNewLocationName = async (effects: T.Effects, raw: string) => {
  const name = raw.trim()
  if (unusableName(name)) {
    throw new Error(i18n('NextExplorer cannot use the name ${name}', { name }))
  }
  if (isReserved(name)) {
    throw new Error(i18n('${name} is reserved by NextExplorer', { name }))
  }
  if ((await readdir(sdk.volumes.data.path)).includes(name)) {
    throw new Error(i18n('A location named ${name} already exists', { name }))
  }
  if (
    (await sdk.getSharedVolumes(effects).once()).some((v) => v.name === name)
  ) {
    throw new Error(
      i18n('A shared volume named ${name} is given to NextExplorer', { name }),
    )
  }
  return name
}

// Why a granted volume cannot take its place beside the locations, or null.
export const sharedVolumeConflict = (name: string, locations: string[]) =>
  unusableName(name) || isReserved(name)
    ? i18n('NextExplorer cannot use the name ${name}', { name })
    : locations.includes(name)
      ? i18n('a location is also named ${name}', { name })
      : null

// Locations are bound when the service starts.
export const reloadLocations = (effects: T.Effects) => sdk.restart(effects)

export const nextcloudHint = async (effects: T.Effects) =>
  (await sdk.getInstalledPackages(effects)).includes('nextcloud')
    ? i18n('Nextcloud picks up the change the next time it starts.')
    : null
