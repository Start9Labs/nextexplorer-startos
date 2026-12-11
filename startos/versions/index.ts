import { VersionGraph } from '@start9labs/start-sdk'
import { current } from './current'
import { v_4_0_1_3 } from './v4.0.1_3'

export const versionGraph = VersionGraph.of({
  current,
  other: [v_4_0_1_3],
})
