import { httpTransport } from '../httpTransport'
import { SyncEngine } from '../syncEngine'
import { engineFixture } from '@/testing/engineFixture'

describe('une réponse 422 ou 401 qui ne vient pas du serveur', () => {
  const replying = (status: number, body: string) => httpTransport({ baseUrl: 'http://x', token: async () => 't', fetchFn: (async () => new Response(body, { status })) as unknown as typeof fetch })

  it.each([
    ['422 HTML d’un intermédiaire', 422, '<html>non</html>', 'server'],
    ['422 JSON sans erreurs de validation', 422, JSON.stringify({ message: 'non' }), 'server'],
    ['422 de validation', 422, JSON.stringify({ message: 'non', errors: { operations: ['non'] } }), 'invalid'],
    ['401 HTML d’un portail', 401, '<html>login</html>', 'server'],
    ['401 du serveur', 401, JSON.stringify({ message: 'Unauthenticated.' }), 'auth'],
  ])('%s', async (_label, status, body, kind) => {
    await expect(replying(status, body).push([])).rejects.toMatchObject({ kind })
  })

  it('un 422 étranger ne rejette rien dans la file', async () => {
    const { db, outbox } = await engineFixture()
    for (let i = 0; i < 3; i++) await outbox.enqueue(undefined, { type: 'x', payload: {} })

    const report = await new SyncEngine({ db, scopes: () => [], transport: replying(422, '<html>non</html>') }).run()

    expect(report.error).toBe('server')
    expect(await outbox.counts()).toMatchObject({ pending: 3, rejected: 0 })
  })
})
