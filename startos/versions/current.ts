import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { volumeRoot } from '../utils'
import { rewritePaths } from '../volumePaths'

export const current = VersionInfo.of({
  version: '4.0.1:3',
  releaseNotes: {
    en_US:
      'Requires StartOS 0.4.3 or later. Shared volumes you give NextExplorer appear beside your locations, read-only or writable as granted. Adding, renaming or removing a location now restarts the service.',
    es_ES:
      'Requiere StartOS 0.4.3 o posterior. Los volúmenes compartidos que le des a NextExplorer aparecen junto a tus ubicaciones, de solo lectura o con escritura según el acceso concedido. Añadir, renombrar o eliminar una ubicación ahora reinicia el servicio.',
    de_DE:
      'Erfordert StartOS 0.4.3 oder neuer. Freigegebene Volumes, die du NextExplorer gibst, erscheinen neben deinen Speicherorten, schreibgeschützt oder beschreibbar je nach gewährtem Zugriff. Das Hinzufügen, Umbenennen oder Entfernen eines Speicherorts startet den Dienst jetzt neu.',
    pl_PL:
      'Wymaga StartOS 0.4.3 lub nowszego. Udostępnione woluminy przyznane NextExplorer pojawiają się obok Twoich lokalizacji, tylko do odczytu lub z zapisem, zgodnie z przyznanym dostępem. Dodanie, zmiana nazwy lub usunięcie lokalizacji uruchamia teraz usługę ponownie.',
    fr_FR:
      "Nécessite StartOS 0.4.3 ou une version ultérieure. Les volumes partagés que vous accordez à NextExplorer apparaissent à côté de vos emplacements, en lecture seule ou en écriture selon l'accès accordé. Ajouter, renommer ou supprimer un emplacement redémarre désormais le service.",
  },
  migrations: {
    // NextExplorer's VOLUME_ROOT moved from /mnt, where `data` was mounted whole.
    up: async ({ effects }) => {
      await sdk.SubContainer.withTemp(
        effects,
        { imageId: 'nextexplorer' },
        sdk.Mounts.of().mountVolume({
          volumeId: 'config',
          subpath: null,
          mountpoint: '/config',
          readonly: false,
        }),
        'move-volume-root',
        (sub) =>
          rewritePaths(sub, [{ op: 'moveRoot', from: '/mnt', to: volumeRoot }]),
      )
    },
    down: IMPOSSIBLE,
  },
}).satisfies('3.1.0:3')
