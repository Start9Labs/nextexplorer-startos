import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'
import { sdk } from '../sdk'
import { configMounts } from '../utils'
import { migrateVolumeRoot } from '../volumePaths'

export const v_4_0_1_3 = VersionInfo.of({
  version: '4.0.1:3',
  releaseNotes: {
    en_US:
      'Requires StartOS 0.4.3 or later. Shared volumes you give NextExplorer appear beside your locations, read-only or writable as granted. Adding, renaming or removing a location now restarts the service. An account given the whole storage root in its Volumes tab loses that assignment; give it the locations it needs.',
    es_ES:
      'Requiere StartOS 0.4.3 o posterior. Los volúmenes compartidos que le des a NextExplorer aparecen junto a tus ubicaciones, de solo lectura o con escritura según el acceso concedido. Añadir, renombrar o eliminar una ubicación ahora reinicia el servicio. Una cuenta a la que se asignó toda la raíz de almacenamiento en su pestaña Volúmenes pierde esa asignación; asígnale las ubicaciones que necesite.',
    de_DE:
      'Erfordert StartOS 0.4.3 oder neuer. Freigegebene Volumes, die du NextExplorer gibst, erscheinen neben deinen Speicherorten, schreibgeschützt oder beschreibbar je nach gewährtem Zugriff. Das Hinzufügen, Umbenennen oder Entfernen eines Speicherorts startet den Dienst jetzt neu. Ein Konto, dem im Reiter Volumes der gesamte Speicherstamm zugewiesen war, verliert diese Zuweisung; weise ihm die benötigten Speicherorte zu.',
    pl_PL:
      'Wymaga StartOS 0.4.3 lub nowszego. Udostępnione woluminy przyznane NextExplorer pojawiają się obok Twoich lokalizacji, tylko do odczytu lub z zapisem, zgodnie z przyznanym dostępem. Dodanie, zmiana nazwy lub usunięcie lokalizacji uruchamia teraz usługę ponownie. Konto, któremu w zakładce Volumes przypisano cały katalog główny magazynu, traci to przypisanie; przypisz mu potrzebne lokalizacje.',
    fr_FR:
      "Nécessite StartOS 0.4.3 ou une version ultérieure. Les volumes partagés que vous accordez à NextExplorer apparaissent à côté de vos emplacements, en lecture seule ou en écriture selon l'accès accordé. Ajouter, renommer ou supprimer un emplacement redémarre désormais le service. Un compte auquel la racine de stockage entière était attribuée dans son onglet Volumes perd cette attribution ; attribuez-lui les emplacements nécessaires.",
  },
  migrations: {
    // NextExplorer's VOLUME_ROOT moved from /mnt, where `data` was mounted whole.
    up: async ({ effects }) => {
      await sdk.SubContainer.withTemp(
        effects,
        { imageId: 'nextexplorer' },
        configMounts,
        'move-volume-root',
        (sub) => migrateVolumeRoot(sub, '/mnt'),
      )
    },
    down: IMPOSSIBLE,
  },
}).satisfies('3.1.0:3')
