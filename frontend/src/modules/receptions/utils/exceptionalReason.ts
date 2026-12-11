/** Motif d'une création exceptionnelle : obligatoire, au moins trois caractères (comme le serveur). */
export const REASON_MIN = 3

export const reasonIsValid = (reason: string) => reason.trim().length >= REASON_MIN
