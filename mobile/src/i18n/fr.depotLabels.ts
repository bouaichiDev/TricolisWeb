/** Textes de l'impression d'étiquettes. */
export const depotLabels = {
  title: 'Étiquette',
  notFound: 'Rien à étiqueter sur l’appareil : synchronisez.',
  format: (value: string) => `${value.replace('x', ' × ')} mm`,
  reason: 'Motif',
  reasons: { reprint: 'Réimpression', damaged_barcode: 'Code-barres abîmé', external_non_compliant: 'Code externe non conforme', new: 'Nouvelle étiquette' } as Record<string, string>,
  destination: 'Imprimer sur',
  print: 'Imprimer',
  open: 'Étiquette',
  dispatched: 'Étiquette remise à l’impression Android : vérifiez qu’elle est sortie.',
  failed: (message: string) => `Impression impossible : ${message}`,
} as const
