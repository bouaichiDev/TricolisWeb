/** Textes de la fin de préparation d'une tournée et du choix du quai (écart 9). */
export const depotPreparation = {
  finish: 'Préparation terminée',
  changeDock: 'Changer de quai',
  title: (number: string) => `Fin de préparation ${number}`,
  dock: 'Quai',
  noDock: 'Sans quai',
  noDocks: 'Aucun quai actif pour ce dépôt : terminez sans quai, ou demandez à votre responsable d’en créer.',
  remaining: (count: number) => (count === 1 ? '1 colis reste à préparer : il restera signalé.' : `${count} colis restent à préparer : ils resteront signalés.`),
  allReady: 'Tous les colis sont traités.',
  confirm: 'Terminer',
  cancel: 'Annuler',
  pending: 'Fin de préparation en attente d’envoi',
  done: (time: string, dock: string | null, remaining: number) =>
    `Préparation terminée à ${time}${dock ? `, quai ${dock}` : ''}${remaining > 0 ? `, ${remaining} colis restant${remaining > 1 ? 's' : ''}` : ''}`,
} as const
