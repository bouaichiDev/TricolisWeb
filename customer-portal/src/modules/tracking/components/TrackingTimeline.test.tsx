import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_TIME_ZONE, setDisplayTimeZone } from '@/shared/utils/timeZone'

import { TrackingTimeline } from './TrackingTimeline'

const item = (at: string, state: 'done' | 'expected') => ({ type: state === 'done' ? 'arrived' : 'planned', title: `Étape ${state}`, description: null, at, state, orderServiceId: null })

describe('heures de la timeline', () => {
  afterEach(() => setDisplayTimeZone(DEFAULT_TIME_ZONE))

  it('montre le passage prévu tel quel, et convertit un instant au fuseau de l’organisation', () => {
    setDisplayTimeZone('America/New_York')

    render(<TrackingTimeline items={[item('2026-07-01T08:00:00', 'expected'), item('2026-07-01T08:00:00+00:00', 'done')]} />)

    expect(screen.getByText(/Prévu · .*08:00/)).toBeInTheDocument()
    expect(screen.getByText(/04:00/)).toBeInTheDocument()
  })
})
