import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const shape = z.looseObject({
  adminPassword: z.string().optional().catch(undefined),
  // Defaults to a fresh random value each boot, which would sign every user out on restart.
  sessionSecret: z.string().optional().catch(undefined),
  // Volume ID to the name NextExplorer's database last recorded for it.
  sharedVolumes: z.record(z.string(), z.string()).catch({}),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.config, subpath: 'startos.json' },
  shape,
)
