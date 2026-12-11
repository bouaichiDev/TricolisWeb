/** Textes du tableau de bord du dépôt (docs/depot/palettes-emplacements-dashboard.md). */
const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

export const depotDashboard = {
  periods: { today: 'Aujourd’hui', yesterday: 'Hier', '7d': '7 jours' },
  live: (time: string) => `Calculé à ${time}`,
  stale: (when: string) => `Hors ligne : chiffres calculés le ${when}, pas en direct.`,
  never: 'Pas encore de tableau du serveur : les compteurs ci-dessous viennent de l’appareil.',
  kpi: {
    toCheck: 'À contrôler', toCheckDetail: (expected: number) => n(expected, 'colis attendu', 'colis attendus'),
    unplaced: 'Sans emplacement', unplacedDetail: (pallets: number) => n(pallets, 'palette à placer', 'palettes à placer'),
    toPrepare: 'À préparer', toPrepareDetail: (tours: number) => n(tours, 'tournée en préparation', 'tournées en préparation'),
    loading: 'À charger', loadingDetail: (today: number) => n(today, 'sortie prévue aujourd’hui', 'sorties prévues aujourd’hui'),
  },
  priority: 'Actions prioritaires',
  allClear: 'Rien d’urgent pour ce dépôt.',
  alerts: {
    departures_at_risk: (c: number) => `${n(c, 'tournée part', 'tournées partent')} bientôt avec des colis non prêts`,
    late_receptions: (c: number) => `${n(c, 'réception', 'réceptions')} en retard`,
    refused_to_handle: (c: number) => `${n(c, 'colis refusé', 'colis refusés')} à traiter au quai`,
    unplaced_packages: (c: number) => `${n(c, 'colis reçu', 'colis reçus')} sans emplacement`,
    unplaced_pallets: (c: number) => `${n(c, 'palette', 'palettes')} sans emplacement`,
    incomplete_preparations: (c: number) => `${n(c, 'préparation terminée', 'préparations terminées')} avec des manquants`,
    provisional_to_reconcile: (c: number) => `${n(c, 'colis sans fiche', 'colis sans fiche')} à rapprocher au back-office`,
    pickups_waiting: (c: number) => `${n(c, 'retrait client attendu', 'retraits client attendus')}`,
    transfers_to_receive: (c: number) => `${n(c, 'transfert', 'transferts')} à recevoir`,
    transfers_to_ship: (c: number) => `${n(c, 'transfert', 'transferts')} en préparation, à expédier`,
    inventory_gaps_to_review: (c: number) => `${n(c, 'inventaire soumis', 'inventaires soumis')}, écarts à valider au back-office`,
    open_anomalies: (c: number) => `${n(c, 'anomalie ouverte', 'anomalies ouvertes')}, à suivre au back-office`,
    open_claims: (c: number) => `${n(c, 'réclamation ouverte', 'réclamations ouvertes')}, à suivre au back-office`,
  } as Record<string, (count: number) => string>,
  quick: {
    title: 'Actions rapides', receive: 'Réception', scan: 'Scanner', pallet: 'Palettes', place: 'Ranger',
    search: 'Chercher', prepare: 'Préparer', loading: 'Chargements', locations: 'Emplacements', provisional: 'Créer un colis', label: 'Étiquette',
    associate: 'Associer un code', pickup: 'Retrait client', transfer: 'Transferts', inventory: 'Inventaire',
  },
  sections: {
    receptions: 'Réceptions', storage: 'Stockage', preparation: 'Préparation', shipping: 'Expédition',
    current: 'maintenant', flow: 'sur la période',
  },
  rows: {
    expected: 'Colis attendus', waiting: 'Réceptions en attente', inProgress: 'Réceptions en cours', toCheck: 'Colis restant à contrôler',
    finished: 'Réceptions terminées', withGaps: 'dont avec écarts', received: 'Colis reçus', refused: 'Colis refusés', missing: 'Colis manquants',
    inStock: 'Colis en stock', placed: 'Colis placés', unplaced: 'Colis sans emplacement', pallets: 'Palettes présentes', palletsUnplaced: 'Palettes sans emplacement',
    toPrepare: 'Colis à préparer', prepared: 'Colis préparés', prepMissing: 'Colis manquants en préparation', toursInPreparation: 'Tournées en préparation',
    finishedComplete: 'Préparations complètes', finishedWithRemaining: 'Préparations terminées avec manquants',
    loadingWaiting: 'Chargements en attente', loadingInProgress: 'Chargements en cours', loadingDone: 'Chargements terminés',
    departures: 'Départs confirmés', exitsToday: 'Sorties prévues aujourd’hui', anomalies: 'Anomalies ouvertes', claims: 'Réclamations ouvertes', provisional: 'Colis sans fiche à rapprocher',
    unknown: 'Colis inconnus signalés', pickups: 'Retraits client attendus', transfersToShip: 'Transferts à expédier', transfersToReceive: 'Transferts à recevoir',
    inventories: 'Inventaires en cours', inventoryGaps: 'Inventaires à valider (écarts)',
  },
} as const
