/**
 * Un média qu'on ne peut pas lire tout de suite, sans que le fichier soit en
 * cause : disque plein à la copie d'envoi, trousseau pas encore ouvert. L'opération
 * attend le prochain passage. Toute autre erreur à l'ouverture vaut fichier
 * illisible : l'opération est rejetée, le fichier gardé.
 */
export class MediaTemporarilyUnavailable extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MediaTemporarilyUnavailable'
  }
}

/** La clé du coffre a disparu alors que des fichiers chiffrés restent : ils sont illisibles, et il faut le dire. */
export class MediaKeyLost extends Error {
  constructor() {
    super('La clé de chiffrement des photos a disparu de cet appareil.')
    this.name = 'MediaKeyLost'
  }
}

/** Plus assez de place sur l'appareil pour écrire une preuve. */
export class DiskFull extends Error {
  constructor() {
    super('Plus assez de place sur l’appareil.')
    this.name = 'DiskFull'
  }
}

/** Un fichier au-delà de ce que le serveur accepte : on le dit tout de suite, plutôt qu'au premier envoi refusé. */
export class MediaTooLarge extends Error {
  constructor(readonly bytes: number) {
    super('Ce fichier est trop volumineux.')
    this.name = 'MediaTooLarge'
  }
}
