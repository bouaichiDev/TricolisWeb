/** Textes de la réception au dépôt : clôture exceptionnelle, colis inconnus signalés, commandes, photos d'un colis. */
const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

export const depotReception = {
  close: {
    unstored: (count: number) => `${count} ${plural(count, 'colis reçu non rangé', 'colis reçus non rangés')}`,
    unstoredHint: 'Pour information : la clôture n’exige pas le rangement.',
    reason: 'Motif de la clôture partielle',
    reasonRequired: 'Indiquez le motif de la clôture partielle (3 caractères au moins).',
    signature: 'Signature de l’agent',
    signatureRequired: 'Signez la clôture partielle.',
    notAllowed: 'Votre compte ne peut pas clôturer partiellement : terminez le constat, ou demandez la clôture à votre responsable.',
  },
  exceptions: {
    title: 'Colis inconnus signalés',
    report: 'Signaler',
    sheetTitle: (code: string) => `Signaler le colis ${code}`,
    hint: 'Le colis n’est pas créé : votre responsable traitera le signalement.',
    comment: 'Commentaire',
    photo: 'Photo du colis',
    save: 'Signaler',
    cancel: 'Annuler',
    queued: 'Signalement enregistré : il partira à la prochaine synchronisation.',
    already: (code: string) => `Le colis ${code} est déjà signalé dans cette réception.`,
    received: 'Reçu par le serveur',
  },
  orders: {
    title: 'Commandes',
    chip: (number: string | null, done: number, total: number) => `${number ?? '—'} · ${done}/${total}`,
    filtered: (number: string | null) => `Commande ${number ?? '—'} : seuls ses colis sont affichés`,
    showAll: 'Toutes les commandes',
  },
  damage: {
    cause: 'Cause du dommage',
    causeRequired: 'Choisissez la cause du dommage.',
    causesMissing: 'Les causes de dommage ne sont pas encore sur l’appareil : synchronisez avant de déclarer un colis endommagé.',
    commentRequired: (label: string) => `Précisez le dommage : le commentaire est obligatoire pour la cause « ${label} ».`,
    anomalyHint: 'Une anomalie « endommagé » sera ouverte pour le responsable.',
    anomalyQueued: 'Anomalie « endommagé » ouverte à l’envoi du constat.',
    anomalyOpen: (label: string) => `Anomalie ouverte : ${label}`,
  },
  photos: {
    title: 'Photos',
    empty: 'Aucune photo pour ce colis.',
    offline: 'Les photos se consultent en ligne : vérifiez le réseau.',
    loading: 'Chargement des photos',
    label: (index: number) => `Photo ${index}`,
  },
} as const
