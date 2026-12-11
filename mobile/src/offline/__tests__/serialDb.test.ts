import { openNodeDb } from '../testing/nodeDb'

describe('file unique de la base locale', () => {
  it('une écriture lancée pendant une transaction attend, et survit à son annulation', async () => {
    const db = openNodeDb()
    await db.exec('CREATE TABLE t (v TEXT)')
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })

    const failing = db.transaction(async (tx) => {
      await tx.run('INSERT INTO t (v) VALUES (?)', ['dans la transaction'])
      await gate
      throw new Error('annulée')
    })
    const outside = db.run('INSERT INTO t (v) VALUES (?)', ['hors transaction'])
    release()

    await expect(failing).rejects.toThrow('annulée')
    await outside
    expect(await db.all<{ v: string }>('SELECT v FROM t')).toEqual([{ v: 'hors transaction' }])
  })

  it('une lecture faite pendant une transaction voit l’état d’avant ou d’après, jamais l’entre-deux', async () => {
    const db = openNodeDb()
    await db.exec('CREATE TABLE t (v INTEGER)')

    const writing = db.transaction(async (tx) => {
      await tx.run('INSERT INTO t (v) VALUES (1)')
      await new Promise((resolve) => setTimeout(resolve, 5))
      await tx.run('INSERT INTO t (v) VALUES (2)')
    })
    const counted = db.first<{ n: number }>('SELECT COUNT(*) AS n FROM t')

    await writing
    expect((await counted)?.n).toBe(2)
  })
})
