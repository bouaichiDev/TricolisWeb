/**
 * Délai avant la prochaine tentative après un échec : 2ⁿ secondes, plafonné
 * à cinq minutes. Un succès remet le compteur à zéro. Le retour du réseau ou
 * de l'application au premier plan relance tout de suite, sans attendre.
 */
export class Backoff {
  private failures = 0

  constructor(private readonly capMs = 5 * 60_000) {}

  /** Délai à attendre après un échec de plus. */
  fail(): number {
    this.failures++
    return Math.min(2 ** this.failures * 1000, this.capMs)
  }

  succeed(): void {
    this.failures = 0
  }

  get attempts(): number {
    return this.failures
  }
}
