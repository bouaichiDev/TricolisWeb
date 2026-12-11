import { waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { session } from '@/shared/api/session'
import { displayTimeZone, setDisplayTimeZone } from '@/shared/utils/timeZone'
import { makeContext } from '@/test/fixtures'
import { renderApp } from '@/test/renderApp'

describe('le fuseau d’affichage du portail est celui du transporteur', () => {
  afterEach(() => {
    session.clear()
    setDisplayTimeZone(null)
  })

  it('pose le fuseau servi par le contexte', async () => {
    const base = makeContext()
    renderApp('/', makeContext([], { carrier: { ...base.carrier, timezone: 'America/New_York' } }))

    await waitFor(() => expect(displayTimeZone()).toBe('America/New_York'))
  })

  it('retombe sur Casablanca sans fuseau servi', async () => {
    setDisplayTimeZone('Europe/Paris')
    renderApp('/', makeContext())

    await waitFor(() => expect(displayTimeZone()).toBe('Africa/Casablanca'))
  })
})
