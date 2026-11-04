import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'

import { Banner, BrandHero, BrandLogo, EmptyState, ErrorState, LoadingSkeleton, OfflineBanner, ScanFeedback } from '..'

describe('retour de scan', () => {
  it('annonce tout de suite le titre, le code et le détail', async () => {
    await render(<ScanFeedback tone="danger" title="Introuvable" code="B-1" detail="Pas dans ce dépôt" testID="feedback" />)

    expect(screen.getByTestId('feedback')).toHaveTextContent('IntrouvableB-1Pas dans ce dépôt')
    expect(screen.getByTestId('feedback').props.accessibilityLiveRegion).toBe('assertive')
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('sans code ni détail : le titre seul', async () => {
    await render(<ScanFeedback tone="success" title="Lu" testID="feedback" />)

    expect(screen.getByTestId('feedback')).toHaveTextContent(/^Lu$/)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('états d’écran', () => {
  it('vide : un titre, un message, un geste', async () => {
    await render(<EmptyState title="Rien" message="Pas de tournée" action={<Text>Geste</Text>} testID="empty" />)

    expect(screen.getByTestId('empty')).toHaveTextContent('RienPas de tournéeGeste')
  })

  it('erreur : le geste pour en sortir', async () => {
    const onRetry = jest.fn()
    await render(<ErrorState title="Lecture impossible" message="Réessayez" onRetry={onRetry} retryTestID="retry" testID="error" />)

    expect(screen.getByTestId('error')).toHaveTextContent('Lecture impossibleRéessayezRéessayer')
    await fireEvent.press(screen.getByTestId('retry'))
    expect(onRetry).toHaveBeenCalled()
  })

  it('erreur sans reprise : pas de bouton', async () => {
    await render(<ErrorState title="Panne" />)

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('chargement : autant de lignes que demandé, et une annonce', async () => {
    await render(<LoadingSkeleton rows={4} variant="card" label="Lecture des tournées" />)

    expect(screen.getAllByTestId('loading-skeleton-row')).toHaveLength(4)
    expect(screen.getByLabelText('Lecture des tournées')).toBeTruthy()
  })
})

describe('hors ligne', () => {
  it('en ligne : rien', async () => {
    await render(<OfflineBanner offline={false} pending={3} />)

    expect(screen.queryByTestId('offline-banner')).toBeNull()
  })

  it('hors ligne : dit où restent les opérations, sans les dire envoyées', async () => {
    const { rerender } = await render(<OfflineBanner offline />)
    expect(screen.getByTestId('offline-banner')).toHaveTextContent('Hors ligne : ce que vous faites reste sur l’appareil.')

    await rerender(<OfflineBanner offline pending={1} />)
    expect(screen.getByTestId('offline-banner')).toHaveTextContent('Hors ligne : 1 opération reste sur l’appareil.')

    await rerender(<OfflineBanner offline pending={2} />)
    expect(screen.getByTestId('offline-banner')).toHaveTextContent('Hors ligne : 2 opérations restent sur l’appareil.')
  })
})

describe('bandeau', () => {
  it.each(['info', 'warning', 'danger', 'success'] as const)('%s : garde son message', async (tone) => {
    await render(<Banner tone={tone} message="Message" testID="banner" />)

    expect(screen.getByTestId('banner')).toHaveTextContent('Message')
  })
})

describe('logo', () => {
  it('ne se déforme pas : la hauteur suit le rapport du fichier', async () => {
    await render(<BrandLogo kind="full" width={144} testID="logo" />)

    expect(screen.getByTestId('logo')).toHaveStyle({ width: 144, height: 144 / (720 / 457) })
    expect(screen.getByLabelText('Tricolis')).toBeTruthy()
  })

  it('le bandeau d’identité existe dans le thème clair', async () => {
    await render(<BrandHero />)

    expect(screen.getByLabelText('Tricolis')).toBeTruthy()
  })
})
