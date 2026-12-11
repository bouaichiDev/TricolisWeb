/** Textes du refus d'un colis en réception et de la réclamation ouverte au dépôt. */
export const depotRefusal = {
  refused: 'Refusé',
  cause: 'Motif du refus',
  reason: 'Motif du refus (obligatoire)',
  reasonRequired: 'Indiquez le motif du refus (3 caractères au moins).',
  causeRequired: 'Choisissez le motif du refus.',
  hint: 'Le colis refusé n’entre pas au dépôt : il ne se range pas.',
  claim: {
    open: 'Réclamation',
    title: (code: string) => `Réclamation sur le colis ${code}`,
    type: 'Type de réclamation',
    description: 'Description (obligatoire)',
    descriptionRequired: 'Décrivez le problème (3 caractères au moins).',
    noTypes: 'Les types de réclamation ne sont pas encore sur l’appareil : synchronisez.',
    save: 'Ouvrir la réclamation',
    cancel: 'Annuler',
    queued: 'Réclamation enregistrée : elle partira à la prochaine synchronisation.',
  },
} as const
