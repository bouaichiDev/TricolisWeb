/** Textes de l'application. Une seule langue pour l'instant : le français. */
export const fr = {
  common: {
    appName: 'Tricolis',
    retry: 'Réessayer',
    logout: 'Se déconnecter',
  },
  login: {
    title: 'Connexion',
    subtitle: 'Dépôt et chauffeurs',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    submit: 'Se connecter',
    required: 'Saisissez votre adresse e-mail et votre mot de passe.',
    notices: {
      revoked: 'L’accès de cet appareil a été fermé. Contactez votre responsable.',
      expired: 'Votre session a expiré. Reconnectez-vous.',
      'other-account': 'Des opérations d’un autre compte attendent encore l’envoi. Reconnectez-vous avec ce compte pour les envoyer.',
    },
    pendingKept: (count: number) =>
      count === 1 ? '1 opération en attente est conservée sur l’appareil.' : `${count} opérations en attente sont conservées sur l’appareil.`,
  },
  organization: {
    title: 'Organisation',
    subtitle: 'Votre compte travaille pour plusieurs organisations. Choisissez celle de cette journée.',
  },
  home: {
    depotTitle: 'Dépôt',
    driverTitle: 'Tournée',
    hello: (name: string) => `Bonjour ${name}`,
    depots: 'Vos dépôts',
    noDepot: 'Aucun dépôt ne vous est affecté.',
    driver: (name: string) => `Chauffeur : ${name}`,
    comingSoon: 'Les réceptions et les tournées arrivent dans les prochaines versions.',
    switchToDriver: 'Passer à la tournée',
    switchToDepot: 'Passer au dépôt',
    openSync: 'Synchronisation',
  },
  sync: {
    title: 'Synchronisation',
    syncNow: 'Synchroniser',
    running: 'Synchronisation…',
    never: 'Jamais synchronisé',
    lastSync: (at: string) => `Dernière synchronisation : ${at}`,
    retryIn: (seconds: number) => `Nouvelle tentative dans ${seconds} s`,
    counts: { pending: 'En attente', conflict: 'En conflit', rejected: 'Refusées', accepted: 'Envoyées' },
    journal: 'Journal',
    emptyJournal: 'Aucune opération pour l’instant.',
    statuses: { pending: 'En attente', accepted: 'Envoyée', rejected: 'Refusée', conflict: 'Conflit' },
    errors: {
      network: 'Serveur injoignable. Les opérations restent sur l’appareil.',
      server: 'Le serveur rencontre un problème. Nouvelle tentative plus tard.',
      scope: 'Un périmètre ne vous est plus ouvert : il a été retiré de l’appareil.',
      auth: 'Session expirée.',
      revoked: 'Accès fermé.',
    },
    conflictsHint: 'Une opération en conflit n’a rien écrasé : la valeur du serveur est conservée.',
  },
} as const
