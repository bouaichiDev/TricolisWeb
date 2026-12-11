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

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/**
 * Identifiant ULID (26 caractères, Crockford) tiré sur l'appareil, pour une entité créée hors ligne (une palette) :
 * 48 bits d'horodatage, puis 80 bits pris du hasard d'un UUID v4 (ses 20 derniers chiffres hexadécimaux).
 */
export function newUlid(now = Date.now()): string {
  let time = ''
  let rest = now
  for (let index = 0; index < 10; index++) {
    time = CROCKFORD[rest % 32] + time
    rest = Math.floor(rest / 32)
  }
  const hex = newOperationId().replace(/-/g, '').slice(-20)
  let random = ''
  for (let index = 0; index < 16; index++) {
    random += CROCKFORD[Number.parseInt(hex.slice(Math.floor((index * 5) / 4), Math.floor((index * 5) / 4) + 2), 16) % 32]
  }
  return time + random
}
