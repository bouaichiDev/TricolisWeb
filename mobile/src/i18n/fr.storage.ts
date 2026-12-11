/** Textes des écritures impossibles sur l'appareil, et du chargement repris après le départ. */
export const storage = {
  full: 'Plus assez de place sur l’appareil : rien n’a été enregistré. Libérez de l’espace (photos, applications), puis recommencez.',
  tooLarge: 'Ce fichier dépasse la limite de 10 Mo : reprenez la photo.',
  keyLost: 'La clé de chiffrement des photos a disparu de cet appareil : ouvrez « Synchronisation » pour la remplacer.',
  failed: 'Enregistrement impossible sur l’appareil : recommencez. Si cela se répète, redémarrez l’application.',
} as const

export const boot = {
  title: 'Démarrage impossible',
  message: 'L’application n’arrive pas à ouvrir ses données sur cet appareil. Vos opérations ne sont pas perdues : réessayez, ou redémarrez le téléphone.',
  retry: 'Réessayer',
} as const

export const reload = {
  open: (count: number) => (count === 1
    ? '1 colis n’est pas chargé. S’il est dans le camion, scannez-le : le serveur vérifiera son état.'
    : `${count} colis ne sont pas chargés. S’ils sont dans le camion, scannez-les : le serveur vérifiera leur état.`),
  conflictHint: 'Si le dépôt l’a préparé depuis, scannez-le de nouveau pour le recharger.',
  notReloadable: (code: string, label: string) => `Le colis ${code} est « ${label} » : il ne se recharge plus.`,
  stopHint: 'Ce colis n’est pas dans le camion pour le serveur : scannez-le au chargement, puis livrez-le.',
  stopAction: 'Ouvrir le chargement',
} as const

export const accountChange = {
  message: (operations: number, media: number) => [
    operations === 1 ? '1 opération refusée ou en conflit reste sur cet appareil' : `${operations} opérations refusées ou en conflit restent sur cet appareil`,
    media > 0 ? (media === 1 ? ', avec 1 photo ou signature' : `, avec ${media} photos ou signatures`) : '',
    '. Ouvrir ce compte les effacera définitivement.',
  ].join(''),
  keep: 'Revenir et les garder',
  confirm: 'Tout effacer et continuer',
} as const
