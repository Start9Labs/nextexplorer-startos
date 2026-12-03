import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  adminEmail,
  appMounts,
  dataMounts,
  dataPath,
  prepareLocations,
  sharedVolumeConflict,
  uiPort,
  volumePath,
  volumeRoot,
} from './utils'
import { pathOps, rewritePaths } from './volumePaths'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting NextExplorer'))

  const secrets = await storeJson
    .read((s) => ({
      adminPassword: s.adminPassword,
      sessionSecret: s.sessionSecret,
    }))
    .const(effects)
  if (!secrets?.adminPassword || !secrets.sessionSecret) {
    // NextExplorer skips its admin bootstrap for a password under six characters.
    throw new Error('Generated secrets are missing from the package store')
  }

  const locations = await prepareLocations()

  const subcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'nextexplorer' },
    appMounts(locations),
    'nextexplorer-sub',
  )

  // Granting, revoking, renaming or changing a volume re-runs main.
  const grants = await sdk.getSharedVolumes(effects).const()
  const mounted: string[] = []
  const unavailable: string[] = []
  const conflicts: string[] = []
  const owned: Record<string, string> = {}
  for (const volume of grants) {
    const conflict = sharedVolumeConflict(volume.name, locations)
    if (conflict) {
      conflicts.push(`${volume.name} (${conflict})`)
      continue
    }
    owned[volume.id] = volume.name
    const outcome = await subcontainer.tryMountSharedVolume({
      id: volume.id,
      mountpoint: volumePath(volume.name),
      readonly: volume.readonly,
    })
    ;(outcome.kind === 'mounted' ? mounted : unavailable).push(volume.name)
  }

  return sdk.Daemons.of(effects)
    .addOneshot('prepare-storage', {
      // Its own subcontainer, so the chown never reaches a shared volume.
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'nextexplorer' },
        dataMounts,
        'storage-sub',
      ),
      exec: {
        // The image's entrypoint chowns /config and /cache but never the storage.
        command: ['chown', '-R', '1000:1000', dataPath],
        user: 'root',
      },
      requires: [],
    })
    .addOneshot('volume-paths', {
      subcontainer,
      exec: {
        fn: async (subcontainer) => {
          const recorded =
            (await storeJson.read((s) => s.sharedVolumes).once()) ?? {}
          await rewritePaths(subcontainer, pathOps(recorded, owned))
          // Replaces the record: a merge would keep revoked volumes.
          await storeJson.update(effects, (store) =>
            store ? { ...store, sharedVolumes: owned } : null,
          )
          return null
        },
      },
      requires: [],
    })
    .addDaemon('primary', {
      subcontainer,
      exec: {
        command: sdk.useEntrypoint(),
        env: {
          AUTH_ADMIN_EMAIL: adminEmail,
          // Upstream re-asserts this on every start, not only the first.
          AUTH_ADMIN_PASSWORD: secrets.adminPassword,
          SESSION_SECRET: secrets.sessionSecret,
          // The OS proxy strips the client's own header and writes exactly one hop.
          TRUST_PROXY: '1',
          TERMINAL_ENABLED: 'false',
          VOLUME_ROOT: volumeRoot,
          // Off, every account reads and writes every volume under VOLUME_ROOT.
          USER_VOLUMES: 'true',
          USER_DIR_ENABLED: 'true',
        },
      },
      ready: {
        display: i18n('Web Interface'),
        fn: () =>
          sdk.healthCheck.checkWebUrl(
            effects,
            `http://localhost:${uiPort}/healthz`,
            {
              successMessage: i18n('The web interface is ready'),
              errorMessage: i18n('The web interface is not ready'),
            },
          ),
      },
      requires: ['prepare-storage', 'volume-paths'],
    })
    .addHealthCheck('shared-volumes', () =>
      grants.length
        ? {
            ready: {
              display: i18n('Shared Volumes'),
              // Decided when the volumes were mounted, so check once.
              gracePeriod: 0,
              trigger: async function* () {
                yield
              },
              fn: () => {
                const lines = [
                  mounted.length &&
                    i18n('Shown beside your locations: ${names}', {
                      names: mounted.join(', '),
                    }),
                  unavailable.length &&
                    i18n('Not available: ${names}', {
                      names: unavailable.join(', '),
                    }),
                  conflicts.length &&
                    i18n('Not shown: ${names}', {
                      names: conflicts.join(', '),
                    }),
                ].filter((l): l is string => !!l)
                return {
                  result:
                    unavailable.length || conflicts.length
                      ? ('failure' as const)
                      : ('success' as const),
                  message: lines.join('. '),
                }
              },
            },
            requires: [],
          }
        : null,
    )
})
