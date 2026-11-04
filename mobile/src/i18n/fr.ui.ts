/** Textes du socle d'interface : navigation, profil, scanner provisoire, composants communs. */
const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

export const nav = {
  label: 'Navigation principale',
  tabs: {
    home: 'Accueil',
    tours: 'Mes tournées',
    scan: 'Scanner',
    activity: 'Activité',
    profile: 'Profil',
    receptions: 'Réceptions',
    preparation: 'Préparation',
    stock: 'Stock',
  },
} as const

export const profileScreen = {
  title: 'Profil',
  organization: 'Organisation',
  driver: 'Chauffeur',
  depots: 'Dépôts',
  work: 'Travail',
  toHandle: 'À traiter',
  nothingToHandle: 'Rien à traiter',
} as const

export const scanScreen = {
  title: 'Scanner',
  camera: 'Scanner avec la caméra',
  read: 'Code lu',
  driverHint: 'Ouvrez la tournée concernée pour traiter ce colis.',
  openTours: 'Ouvrir mes tournées',
  emptyTitle: 'Prêt à scanner',
  driverEmpty: 'Douchette ou caméra : le code lu s’affiche ici.',
  depotEmpty: 'Un colis de ce dépôt ouvre directement sa fiche.',
  notFound: 'Colis introuvable',
  ambiguous: 'Code ambigu',
  ambiguousDetail: (code: string) => `Plusieurs colis portent le code ${code} : ouvrez le stock pour choisir le bon.`,
  noDepot: 'Aucun dépôt ne vous est affecté : rien à scanner ici.',
} as const

export const activityScreen = {
  title: 'Activité',
} as const

export const ui = {
  back: 'Retour',
  cancel: 'Annuler',
  loading: 'Chargement',
  /** Trois états distincts : une opération en attente n'est jamais présentée comme confirmée. */
  stage: { device: 'Enregistré sur l’appareil', server: 'Reçu par le serveur', depot: 'Confirmé au dépôt' },
  sync: {
    pending: (count: number) => `${count} ${plural(count, 'opération', 'opérations')} en attente sur l’appareil`,
    toHandle: (count: number) => `${count} ${plural(count, 'opération', 'opérations')} à traiter`,
  },
  offline: {
    message: 'Hors ligne : ce que vous faites reste sur l’appareil.',
    pending: (count: number) => `Hors ligne : ${count} ${plural(count, 'opération reste', 'opérations restent')} sur l’appareil.`,
  },
  stepper: {
    decrease: (label: string) => `Retirer un : ${label}`,
    increase: (label: string) => `Ajouter un : ${label}`,
  },
  photo: {
    add: 'Ajouter',
    required: (label: string) => `${label} (obligatoire)`,
    remove: (index: number) => `Retirer la photo ${index}`,
  },
} as const
