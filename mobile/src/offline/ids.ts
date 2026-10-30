/**
 * Identifiant d'opération : UUID v4, tiré sur l'appareil. `crypto.randomUUID`
 * existe sous Hermes (React Native récent) comme sous Node ; à défaut,
 * `expo-crypto` le fournit.
 */
export function newOperationId(): string {
  const native = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID
  if (native) return native.call((globalThis as { crypto: object }).crypto)

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-crypto') as { randomUUID: () => string }).randomUUID()
}
