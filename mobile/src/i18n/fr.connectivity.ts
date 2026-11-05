export const connectivity = {
  /** Dans l'en-tête : le plus court possible. */
  compact: { wifi: 'Wi-Fi', '5g': '5G', '4g': '4G', '3g': '3G', '2g': '2G', ethernet: 'Ethernet', mobile: 'Mobile', offline: 'Hors ligne', unknown: 'Inconnu' },
  network: { wifi: 'Wi-Fi', '5g': '5G', '4g': '4G / LTE', '3g': '3G', '2g': '2G', ethernet: 'Ethernet', mobile: 'Mobile', offline: 'Hors ligne', unknown: 'Type inconnu' },
  server: {
    reachable: 'Joignable',
    unreachable: 'Injoignable',
    failing: 'Répond avec une erreur',
    checking: 'Vérification…',
    unknown: 'Pas encore vérifié',
    noNetwork: 'Pas de réseau',
  },
  sync: {
    synced: 'Synchronisé',
    syncing: 'En cours',
    pending: 'En attente',
    error: 'Erreur',
    conflict: 'Conflit à traiter',
    never: 'Jamais synchronisé',
  },
  panel: {
    title: 'Connexion',
    network: 'Réseau',
    server: 'Serveur Tricolis',
    sync: 'Synchronisation',
    pending: 'Opérations en attente',
    toHandle: 'À traiter',
    lastSync: 'Dernière synchronisation',
    never: 'Jamais',
    checkedAt: (time: string) => `Vérifié à ${time}`,
    triedAt: (time: string) => `Dernier essai à ${time}`,
    noServer: 'Le réseau fonctionne, mais le serveur ne répond pas. Vos opérations restent sur l’appareil.',
    failing: 'Le serveur répond avec une erreur. Vos opérations restent sur l’appareil.',
    offline: 'Pas de réseau : vous pouvez continuer. Vos opérations restent sur l’appareil.',
    syncNow: 'Synchroniser maintenant',
    close: 'Fermer',
    details: 'Voir le détail',
  },
  /** Lu par le lecteur d'écran : les trois informations, en toutes lettres. */
  describe: (network: string, server: string, sync: string, pending: number) =>
    `Réseau : ${network}. Serveur : ${server}. Synchronisation : ${sync}${pending > 0 ? `, ${pending} en attente` : ''}.`,
}
