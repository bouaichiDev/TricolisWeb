/**
 * Borne une demande réseau : passé `ms`, elle est annulée et `onTimeout` donne
 * l'erreur à lever. La course protège aussi d'un `fetch` qui ignorerait
 * l'annulation : rien ne peut retenir un passage de synchronisation sans fin.
 */
export function withTimeout<T>(ms: number, onTimeout: () => Error, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(onTimeout())
    }, ms)
  })
  return Promise.race([work(controller.signal), expired]).finally(() => clearTimeout(timer))
}
