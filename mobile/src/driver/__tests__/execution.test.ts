import { blankDraft, executionTotals, firstProblem, itemResult, reasonRequired, stepDraft } from '@/driver/delivery/execution'
import type { Article } from '@/driver/delivery/types'

const article = (quantity: number, orderLineId = 'L1'): Article => ({ orderLineId, name: `Article ${orderLineId}`, articleCode: null, quantity })
const draft = (patch: Partial<ReturnType<typeof blankDraft>> = {}, base = 2) => ({ ...blankDraft(article(base)), ...patch })

describe('le compte rendu d’un article', () => {
  it('propose tout réalisé', () => {
    expect(blankDraft(article(2))).toEqual({ done: '2', notDone: '0', missing: '0', damaged: '0', reason: '' })
  })

  it('lit la virgule et le point, jamais une valeur négative', () => {
    expect(itemResult(article(2), draft({ done: '0,5', notDone: '0.5', missing: 'x', damaged: '-1', reason: ' ' }))).toEqual({ orderLineId: 'L1', done: 0.5, notDone: 0.5, missing: 0, damaged: 0, reason: null })
  })

  it('exige un motif dès que tout n’est pas réalisé', () => {
    expect(reasonRequired(article(2), draft())).toBe(false)
    expect(reasonRequired(article(2), draft({ done: '1' }))).toBe(true)
    expect(reasonRequired(article(0.5), { ...blankDraft(article(0.5)), done: '0,5' })).toBe(false)
  })
})

describe('la cohérence avant validation', () => {
  const drafts = (values: Record<string, ReturnType<typeof draft>>) => (subject: Article) => values[subject.orderLineId] ?? blankDraft(subject)

  it('ne dit rien quand tout est réalisé', () => {
    expect(firstProblem([article(2)], drafts({}))).toBeNull()
  })

  it('refuse un total qui dépasse, avant de réclamer le motif', () => {
    const subject = article(2)

    expect(firstProblem([subject], drafts({ L1: draft({ damaged: '1' }) }))).toEqual({ kind: 'tooMany', article: subject })
  })

  it('réclame le motif du premier article incomplet', () => {
    const first = article(2)
    const second = article(1, 'L2')

    expect(firstProblem([first, second], drafts({ L2: { ...blankDraft(second), done: '0' } }))).toEqual({ kind: 'reason', article: second })
    expect(firstProblem([first, second], drafts({ L2: { ...blankDraft(second), done: '0', reason: 'absent' } }))).toBeNull()
  })

  it('compare au millième, comme la base', () => {
    const subject = article(0.3)

    expect(firstProblem([subject], drafts({ L1: { ...blankDraft(subject), done: '0.1', notDone: '0.2', reason: 'x' } }))).toBeNull()
  })
})

describe('les boutons moins et plus', () => {
  const subject = article(2)

  it('un plus sur une autre colonne prend sur le réalisé : le total ne dépasse jamais', () => {
    expect(stepDraft(subject, draft(), 'damaged', 1)).toMatchObject({ done: '1', damaged: '1' })
    expect(stepDraft(subject, draft({ done: '0', damaged: '2' }), 'missing', 1)).toMatchObject({ done: '0', missing: '0', damaged: '2' })
  })

  it('un moins sur une autre colonne rend au réalisé', () => {
    expect(stepDraft(subject, draft({ done: '1', damaged: '1' }), 'damaged', -1)).toMatchObject({ done: '2', damaged: '0' })
  })

  it('le réalisé monte jusqu’à la quantité, descend jusqu’à zéro', () => {
    expect(stepDraft(subject, draft(), 'done', 1)).toMatchObject({ done: '2' })
    expect(stepDraft(subject, draft(), 'done', -1)).toMatchObject({ done: '1' })
    expect(stepDraft(subject, draft({ done: '0' }), 'done', -1)).toMatchObject({ done: '0' })
    expect(stepDraft(subject, draft({ done: '0' }), 'done', 1)).toMatchObject({ done: '1' })
  })

  it('garde les quantités décimales sans dépasser', () => {
    const half = article(1.5)
    const base = blankDraft(half)

    expect(stepDraft(half, base, 'damaged', 1)).toMatchObject({ done: '0.5', damaged: '1' })
    expect(stepDraft(half, { ...base, done: '0.5', damaged: '1' }, 'damaged', 1)).toMatchObject({ done: '0', damaged: '1.5' })
    expect(stepDraft(half, { ...base, done: '1.2' }, 'done', 1)).toMatchObject({ done: '1.5' })
  })

  it('ne touche pas au motif', () => {
    expect(stepDraft(subject, draft({ reason: 'Pied cassé' }), 'damaged', 1).reason).toBe('Pied cassé')
  })
})

describe('le résumé', () => {
  it('additionne par colonne et dit ce qui reste à affecter', () => {
    const first = article(2)
    const second = article(1, 'L2')
    const values: Record<string, ReturnType<typeof draft>> = { L1: draft({ done: '1', damaged: '1' }), L2: { ...blankDraft(second), done: '0,5' } }

    expect(executionTotals([first, second], (subject) => values[subject.orderLineId])).toEqual({ planned: 3, done: 1.5, notDone: 0, missing: 0, damaged: 1, unassigned: 0.5 })
  })
})
