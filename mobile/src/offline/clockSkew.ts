/** Ce que le chronomètre lit : l'écart connu entre l'horloge de l'appareil et celle du serveur. */
export interface ClockSkew {
  /** L'appareil est en avance si positif ; `null` tant que le serveur n'a jamais répondu. */
  skewMs(): number | null
  /** La date d'une réponse du serveur. Précise à la seconde : les petits écarts n'ont pas de sens ici. */
  note(serverDate: string | null | undefined, deviceNowMs?: number): void
}

interface SkewStore {
  get(): number | null
  set(value: number): void
}

/**
 * L'écart d'horloge, appris de l'en-tête `Date` des réponses, gardé pour le prochain démarrage sans réseau. Il ne corrige aucune heure envoyée : il sert à dire
 * au chauffeur que le temps affiché n'est qu'indicatif, le serveur restant maître de la durée officielle.
 */
export function clockSkew(store: SkewStore = memorySkew()): ClockSkew {
  return {
    skewMs: () => store.get(),
    note(serverDate, deviceNowMs = Date.now()) {
      if (!serverDate) return
      const server = new Date(serverDate).getTime()
      if (!Number.isNaN(server)) store.set(deviceNowMs - server)
    },
  }
}

function memorySkew(): SkewStore {
  let value: number | null = null
  return { get: () => value, set: (next) => { value = next } }
}
