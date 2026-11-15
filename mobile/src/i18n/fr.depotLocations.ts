/** Textes des emplacements du dépôt. */
const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

export const depotLocations = {
  title: 'Emplacements',
  search: 'Chercher (code, zone, allée)',
  create: 'Nouvel emplacement',
  empty: 'Aucun emplacement ne correspond.',
  notFound: 'Emplacement introuvable sur l’appareil : synchronisez.',
  unknown: (code: string) => `Aucun emplacement ${code} dans ce dépôt.`,
  where: (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || 'Sans zone',
  waiting: 'En attente d’envoi',
  refused: (message: string | null) => `Refusé par le serveur${message ? ` : ${message}` : ''}`,
  temporary: 'Temporaire',
  form: {
    createTitle: 'Nouvel emplacement', editTitle: (code: string) => `Modifier ${code}`,
    code: 'Code (obligatoire)', barcode: 'Code-barres (facultatif, sinon le code)', zone: 'Zone', aisle: 'Allée', rack: 'Rack', level: 'Niveau',
    status: 'Statut', save: 'Enregistrer', cancel: 'Annuler',
    statuses: { active: 'Actif', temporary: 'Temporaire', inactive: 'Inactif', blocked: 'Bloqué' } as Record<string, string>,
  },
  edit: 'Modifier',
  content: 'Contenu',
  pallets: (count: number) => `${count} ${plural(count, 'palette', 'palettes')}`,
  packages: (count: number) => `${count} colis`,
  contentEmpty: 'Rien à cet emplacement : scannez un colis ou une palette pour l’y placer.',
  scanHint: 'Scanner un colis ou une palette à placer ici',
  placedPackage: (code: string, location: string) => `Colis ${code} placé en ${location}.`,
  placedPallet: (reference: string, location: string) => `Palette ${reference} placée en ${location} : ses colis suivent.`,
  onPallet: (code: string, reference: string) => `Le colis ${code} est sur la palette ${reference} : placez la palette.`,
  unknownCode: (code: string) => `Ni colis ni palette ${code} dans ce dépôt.`,
} as const
