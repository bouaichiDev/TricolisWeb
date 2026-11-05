const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`)

/** Textes de la clôture de tournée par le chauffeur : jamais « clôturée » avant l'accusé du serveur. */
export const completion = {
  open: 'Terminer la tournée',
  retry: 'Réessayer la clôture',
  title: (number: string) => `Terminer la tournée ${number}`,
  loading: 'Lecture du récapitulatif sur l’appareil…',
  pending: 'Clôture en attente d’envoi : le serveur ne l’a pas encore confirmée.',
  done: 'Tournée clôturée',
  refused: (message: string) => `Clôture refusée par le serveur${message ? ` : ${message}` : ''}`,
  stopClosing: 'Clôture en attente d’envoi : plus rien ne se saisit à cet arrêt.',
  note: 'La clôture part à la prochaine synchronisation. Le serveur revérifie tout avant de l’accepter.',
  blocking: {
    not_configured: 'Les règles de clôture ne sont pas encore sur cet appareil : synchronisez.',
    no_transition: 'Le cycle de vie des tournées ne permet pas de clôturer celle-ci : prévenez le back-office.',
    open_stops: 'Terminez ou passez ces arrêts avant de clôturer :',
    anomalies_forbidden: 'Cette tournée ne se clôture pas avec des anomalies : réglez-les ou prévenez le back-office.',
  },
  stop: (sequence: number, name: string | null) => `Arrêt ${sequence}${name ? ` : ${name}` : ''}`,
  outcomes: 'Colis',
  outcome: (label: string, count: number) => `${label} : ${count}`,
  anomaliesTitle: 'Anomalies',
  noAnomaly: 'Aucune anomalie : tout est en ordre.',
  anomaly: {
    on_truck: (names: string[]) => `${plural(names.length, 'colis encore dans le camion', 'colis encore dans le camion')} : ${names.join(', ')}`,
    refused: (names: string[]) => `${plural(names.length, 'colis refusé ou non livré encore dans le camion', 'colis refusés ou non livrés encore dans le camion')} : ${names.join(', ')}`,
    return_not_submitted: () => 'Fin du déchargement non déclarée : le retour reste à faire après la clôture.',
    open_services: (names: string[]) => `${plural(names.length, 'service sans issue', 'services sans issue')} : ${names.join(', ')}`,
    open_activities: (names: string[]) => `${plural(names.length, 'activité ouverte', 'activités ouvertes')} : ${names.join(', ')}`,
    missing: (names: string[]) => `${plural(names.length, 'colis non retrouvé au retour', 'colis non retrouvés au retour')} : ${names.join(', ')}`,
  },
  pendingOperations: (count: number) => `${plural(count, 'opération attend', 'opérations attendent')} l’envoi : elles partiront avant la clôture.`,
  reason: (required: boolean) => (required ? 'Motif de la clôture (obligatoire)' : 'Motif de la clôture'),
  confirm: 'Confirmer la clôture',
  cancel: 'Annuler',
  listPending: 'Clôture en attente d’envoi',
} as const
