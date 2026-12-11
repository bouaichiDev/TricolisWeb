import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'

import { PackageCard, palettes, ProgressIndicator, ServiceCard, StageBadge, StatusBadge, SyncStatus, TourCard, toneColors } from '..'

const fullColor = (label: string) => screen.getByText(label).props.style.flat(Infinity).reduce((all: object, style: object) => ({ ...all, ...style }), {}).color

describe('statuts', () => {
  it('le badge affiche le libellé reçu, jamais un statut à lui', async () => {
    await render(<StatusBadge label="Libellé du référentiel" tone="success" testID="badge" />)

    expect(screen.getByTestId('badge')).toHaveTextContent('Libellé du référentiel')
    expect(fullColor('Libellé du référentiel')).toBe(palettes.light.success)
  })

  it('les trois états d’une opération restent distincts, et seul le dépôt est en vert', async () => {
    await render(<><StageBadge stage="device" /><StageBadge stage="server" /><StageBadge stage="depot" /></>)

    expect(fullColor('Enregistré sur l’appareil')).toBe(toneColors(palettes.light, 'neutral').foreground)
    expect(fullColor('Reçu par le serveur')).toBe(palettes.light.info)
    expect(fullColor('Confirmé au dépôt')).toBe(palettes.light.success)
  })

  it('une opération en attente peut garder son libellé, pas son ton', async () => {
    await render(<StageBadge stage="device" label="En attente d’envoi" />)

    expect(fullColor('En attente d’envoi')).toBe(toneColors(palettes.light, 'neutral').foreground)
  })
})

describe('cartes métier', () => {
  it('une tournée sans données n’invente rien', async () => {
    await render(<TourCard title="T-1" testID="tour" />)

    expect(screen.getByTestId('tour')).toHaveTextContent('T-1')
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('une tournée complète montre date, statut, avancement et état local, et s’ouvre', async () => {
    const onPress = jest.fn()
    await render(
      <TourCard
        title="T-1"
        subtitle="4 novembre"
        status={{ label: 'En cours', tone: 'info' }}
        progress={{ value: 3, total: 8, label: 'Chargés' }}
        details={[{ text: 'Deux colis à préparer', icon: 'alert', tone: 'warning', testID: 'detail' }]}
        stage="device"
        onPress={onPress}
        testID="tour"
      />,
    )

    expect(screen.getByText('En cours')).toBeOnTheScreen()
    expect(screen.getByText('3 / 8')).toBeOnTheScreen()
    expect(screen.getByTestId('detail')).toHaveTextContent('Deux colis à préparer')
    expect(screen.getByText('Enregistré sur l’appareil')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('tour'))
    expect(onPress).toHaveBeenCalled()
  })

  it('un colis : le code, puis ce qu’on lui passe', async () => {
    await render(<PackageCard barcode="B-1" subtitle="CMD-1 · IKEA" status={{ label: 'Reçu', tone: 'neutral' }} details={[{ text: 'Allée A', icon: 'mapPin' }]} testID="package"><Text>Geste</Text></PackageCard>)

    expect(screen.getByTestId('package')).toHaveTextContent('B-1ReçuCMD-1 · IKEAAllée AGeste')
  })

  it('une prestation sans instruction n’en affiche pas', async () => {
    await render(<ServiceCard name="Montage" status={{ label: 'À faire' }} details={[{ text: 'Début 08:00' }]} stage="server" testID="service" />)

    expect(screen.getByTestId('service')).toHaveTextContent('MontageÀ faireDébut 08:00Reçu par le serveur')
  })
})

describe('avancement', () => {
  it('borne la barre et garde les nombres réels', async () => {
    await render(<ProgressIndicator value={12} total={8} label="Colis" testID="progress" />)

    expect(screen.getByTestId('progress')).toHaveTextContent('Colis12 / 8')
    expect(screen.getByTestId('progress-fill')).toHaveStyle({ width: '100%' })
  })

  it('sans total : zéro, pas une division par zéro', async () => {
    await render(<ProgressIndicator value={0} total={0} testID="progress" />)

    expect(screen.getByTestId('progress-fill')).toHaveStyle({ width: '0%' })
  })
})

describe('état de la synchronisation', () => {
  const base = { running: false, pending: 0, toHandle: 0, lastSync: 'Dernière synchronisation : 08:00' }

  it('rien en attente : la date du passage, sans prétendre que tout est confirmé', async () => {
    await render(<SyncStatus {...base} testID="sync" />)

    expect(screen.getByTestId('sync')).toHaveTextContent('Dernière synchronisation : 08:00')
    expect(screen.getByTestId('sync')).not.toHaveTextContent(/confirm|à jour/i)
  })

  it('en attente : sur l’appareil, dit comme tel', async () => {
    await render(<SyncStatus {...base} pending={2} testID="sync" />)

    expect(screen.getByTestId('sync')).toHaveTextContent('2 opérations en attente sur l’appareilDernière synchronisation : 08:00')
  })

  it('à traiter passe avant tout, l’erreur s’affiche, et la ligne mène quelque part', async () => {
    const onPress = jest.fn()
    await render(<SyncStatus {...base} pending={2} toHandle={1} running error="Serveur injoignable." onPress={onPress} testID="sync" />)

    expect(screen.getByTestId('sync')).toHaveTextContent('1 opération à traiterServeur injoignable.')
    await fireEvent.press(screen.getByTestId('sync'))
    expect(onPress).toHaveBeenCalled()
  })
})
