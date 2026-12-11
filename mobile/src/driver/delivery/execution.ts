import type { Article, ItemResult } from './types'

export type QuantityKey = 'done' | 'notDone' | 'missing' | 'damaged'

/** Le texte saisi, gardé tel quel (« 1, » puis « 1,5 ») ; lu en nombre à l'enregistrement. */
export type ItemDraft = Record<QuantityKey, string> & { reason: string }

export const blankDraft = (article: Article): ItemDraft => ({ done: String(article.quantity), notDone: '0', missing: '0', damaged: '0', reason: '' })

const amount = (text: string) => Math.max(0, Number(text.replace(',', '.')) || 0)
/** Comparaison au millième, comme les quantités en base (`decimal(12,3)`). */
const milli = (value: number) => Math.round(value * 1000)
const text = (thousandths: number) => String(thousandths / 1000)

export const itemResult = (article: Article, draft: ItemDraft): ItemResult => ({
  orderLineId: article.orderLineId, done: amount(draft.done), notDone: amount(draft.notDone), missing: amount(draft.missing),
  damaged: amount(draft.damaged), reason: draft.reason.trim() === '' ? null : draft.reason,
})

const sum = (draft: ItemDraft) => milli(amount(draft.done)) + milli(amount(draft.notDone)) + milli(amount(draft.missing)) + milli(amount(draft.damaged))

/** Le motif n'est exigé que si tout n'est pas réalisé. */
export const reasonRequired = (article: Article, draft: ItemDraft) => milli(amount(draft.done)) < milli(article.quantity)

/** Le total dépasse la quantité de la prestation. */
export const exceeds = (article: Article, draft: ItemDraft) => sum(draft) > milli(article.quantity)

export type ExecutionProblem = { kind: 'tooMany' | 'reason'; article: Article }

/** La première raison de ne pas enregistrer : un total qui dépasse, puis un motif manquant. */
export function firstProblem(articles: readonly Article[], draftOf: (article: Article) => ItemDraft): ExecutionProblem | null {
  for (const article of articles) {
    const draft = draftOf(article)
    if (exceeds(article, draft)) return { kind: 'tooMany', article }
    if (reasonRequired(article, draft) && draft.reason.trim() === '') return { kind: 'reason', article }
  }
  return null
}

/**
 * Un appui sur moins ou plus, d'une unité, jamais au-delà de la quantité : une autre colonne prend
 * d'abord ce qui reste à affecter, puis sur le réalisé, et lui rend ce qu'elle retire.
 */
export function stepDraft(article: Article, draft: ItemDraft, field: QuantityKey, delta: 1 | -1): ItemDraft {
  const one = 1000
  const current = milli(amount(draft[field]))
  const done = milli(amount(draft.done))
  const room = Math.max(0, milli(article.quantity) - sum(draft))

  if (delta === -1) {
    const removed = Math.min(one, current)
    if (field === 'done') return { ...draft, done: text(done - removed) }
    return { ...draft, [field]: text(current - removed), done: text(done + removed) }
  }
  if (field === 'done') return { ...draft, done: text(done + Math.min(one, room)) }
  const added = Math.min(one, room + done)
  return { ...draft, [field]: text(current + added), done: text(done - Math.max(0, added - room)) }
}

export type ExecutionTotals = Record<QuantityKey, number> & { planned: number; unassigned: number }

/** Le résumé avant validation, tous articles confondus. */
export function executionTotals(articles: readonly Article[], draftOf: (article: Article) => ItemDraft): ExecutionTotals {
  const add = (pick: (article: Article, draft: ItemDraft) => number) => articles.reduce((total, article) => total + milli(pick(article, draftOf(article))), 0) / 1000
  const planned = add((article) => article.quantity)
  const totals = {
    done: add((_, draft) => amount(draft.done)), notDone: add((_, draft) => amount(draft.notDone)),
    missing: add((_, draft) => amount(draft.missing)), damaged: add((_, draft) => amount(draft.damaged)),
  }
  const unassigned = (milli(planned) - milli(totals.done) - milli(totals.notDone) - milli(totals.missing) - milli(totals.damaged)) / 1000
  return { planned, ...totals, unassigned: Math.max(0, unassigned) }
}
