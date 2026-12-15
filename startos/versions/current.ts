import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '4.0.1:5',
  releaseNotes: {
    en_US:
      'Files and folders can be copied and moved into shared volumes on network shares.',
    es_ES:
      'Los archivos y carpetas se pueden copiar y mover a volúmenes compartidos en recursos de red.',
    de_DE:
      'Dateien und Ordner lassen sich in freigegebene Volumes auf Netzwerkfreigaben kopieren und verschieben.',
    pl_PL:
      'Pliki i foldery można kopiować i przenosić do woluminów współdzielonych w udziałach sieciowych.',
    fr_FR:
      'Les fichiers et dossiers peuvent être copiés et déplacés vers des volumes partagés sur un partage réseau.',
  },
  migrations: {
    up: async () => {},
    down: IMPOSSIBLE,
  },
}).satisfies('3.1.0:3')
