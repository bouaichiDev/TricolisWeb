import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'

import { session } from '@/shared/api/session'
import { displayTimeZone, setDisplayTimeZone } from '@/shared/utils/timeZone'
import { makeMembership, makeUser, ORGANIZATION_ID } from '@/test/fixtures'
import { API, server } from '@/test/server'

import { AuthProvider } from './AuthProvider'

function serve(timezone?: string) {
  session.setToken('test-token')
  session.setOrganizationId(ORGANIZATION_ID)
  server.use(http.get(`${API}/auth/me`, () => HttpResponse.json({ data: { user: makeUser([makeMembership({ timezone })]) }, meta: {} })))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <p>écran</p>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('le fuseau d’affichage suit l’organisation active', () => {
  afterEach(() => {
    session.setToken(null)
    setDisplayTimeZone(null)
  })

  it('pose le fuseau servi par /auth/me', async () => {
    serve('America/New_York')

    await screen.findByText('écran')
    await waitFor(() => expect(displayTimeZone()).toBe('America/New_York'))
  })

  it('retombe sur Casablanca si l’API n’en sert pas', async () => {
    setDisplayTimeZone('Europe/Paris')
    serve(undefined)

    await waitFor(() => expect(displayTimeZone()).toBe('Africa/Casablanca'))
  })
})
