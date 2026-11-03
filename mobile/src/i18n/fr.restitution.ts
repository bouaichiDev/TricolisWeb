/** Textes de la section « Colis à restituer » de l'accueil du chauffeur. */
export const restitution = {
  title: (count: number) => `Colis à restituer (${count})`,
  hint: 'Ces colis sont encore dans votre camion, mais leur tournée ne vous est plus affectée. Rapportez-les au dépôt : il confirmera.',
  notConfigured: 'La restitution n’est pas encore paramétrée sur cet appareil : synchronisez, ou prévenez le back-office.',
  tour: (number: string) => `Tournée ${number}`,
  loadedAt: (when: string) => `Chargé le ${when}`,
  pending: 'En attente d’envoi',
  sent: 'Restitution envoyée : à confirmer par le dépôt',
  refused: (message: string | null) => `Restitution refusée par le serveur${message ? ` : ${message}` : ''}`,
  action: 'Restituer',
  actionA11y: (code: string) => `Restituer le colis ${code}`,
  sheetTitle: (code: string) => `Restituer ${code}`,
  save: 'Enregistrer la restitution',
  scan: {
    unknown: (code: string) => `Le colis ${code} n’est pas à restituer : rien n’est enregistré.`,
    ambiguous: (code: string) => `Plusieurs colis portent le code ${code} : choisissez-le dans la liste.`,
    already: (code: string) => `Le colis ${code} est déjà restitué.`,
  },
} as const
