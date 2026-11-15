import type { Db } from './db'

/** L'opération d'association d'un code externe à un colis (objectif 2). */
export const ALIAS = 'package.alias.add'

const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase()

/**
 * La résolution d'un code scanné sur l'appareil, comme au serveur (`Package::withCode`) : la référence principale ou
 * un code alternatif actif (servi, ou associé ici et pas encore envoyé). Un code vide ne désigne rien.
 */
export function matchesCode(target: { barcode?: string | null; aliases?: unknown } | null | undefined, code: string): boolean {
  const wanted = norm(code)
  if (wanted === '' || target === null || target === undefined) return false
  if (norm(target.barcode) === wanted) return true
  return Array.isArray(target.aliases) && target.aliases.some((alias) => typeof alias === 'string' && norm(alias) === wanted)
}

/** Une association ou une désactivation encore sur l'appareil. */
export type AliasChange = { code: string; active: boolean }

/**
 * Les codes associés (ou désactivés) sur cet appareil et pas encore acceptés, par colis et dans l'ordre : ajoutés aux
 * codes servis, ils font reconnaître le scan suivant tout de suite, avant même la synchronisation.
 */
export async function pendingAliases(db: Db): Promise<Map<string, AliasChange[]>> {
  const rows = await db.all<{ payload: string }>("SELECT payload FROM outbox WHERE type = ? AND status = 'pending' ORDER BY seq", [ALIAS])
  const byPackage = new Map<string, AliasChange[]>()
  for (const row of rows) {
    const payload = JSON.parse(row.payload) as { packageId?: string; code?: string; active?: boolean }
    if (typeof payload.packageId !== 'string' || typeof payload.code !== 'string') continue
    byPackage.set(payload.packageId, [...(byPackage.get(payload.packageId) ?? []), { code: payload.code, active: payload.active !== false }])
  }
  return byPackage
}

/** Les codes alternatifs d'un colis : ceux servis, puis chaque changement en attente appliqué dans l'ordre. */
export function aliasesOf(served: unknown, changes: readonly AliasChange[] = []): string[] {
  const codes = new Map<string, string>()
  for (const code of Array.isArray(served) ? served : []) if (typeof code === 'string') codes.set(norm(code), code)
  for (const change of changes) {
    if (change.active) codes.set(norm(change.code), change.code)
    else codes.delete(norm(change.code))
  }
  return [...codes.values()]
}
