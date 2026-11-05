import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { serviceState } from '@/driver/delivery/serviceState'
import type { ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Button, type DetailLine, ServiceCard as ServiceFrame, spacing, StageBadge, Text, type Tone, type, usePalette } from '@/ui'

import { OutcomeSheet } from './OutcomeSheet'

interface ServiceCardProps {
  service: ServiceView
  reached: boolean
  /** La clôture de la tournée attend l'envoi : plus de fin de prestation à saisir. */
  locked?: boolean
  referentials: Referentials | null
  outcomes: string[]
  label: (code: string) => string
  onStart: () => void
  onEnd: () => void
  onClose: (status: string, reason: string | null) => Promise<void>
}

/**
 * Une prestation de l'arrêt : statut, début, durée réelle, articles et le seul geste à faire
 * maintenant (démarrer, terminer, saisir l'issue). Les issues sont dans une feuille ; le statut du
 * service ne dépend pas de la livraison des colis. Preuve et réclamations : `ProofClaims`.
 */
export function ServiceCard({ service, reached, locked = false, referentials, outcomes, label, onStart, onEnd, onClose }: ServiceCardProps) {
  const palette = usePalette()
  const [closing, setClosing] = useState(false)
  const { shown, final, offered, startedAt, duration, main, canClose, noOutcome } = serviceState(service, { reached, locked, referentials, outcomes })
  const pending = service.pendingStart !== null || service.pendingEnd !== null || service.pendingStatus !== null
  const tone: Tone = service.refused !== null ? 'danger' : startedAt && !final ? 'info' : 'neutral'
  const articles = (service.articles ?? []).map((article) => fr.service.report.article(article.name, article.quantity))
  const details: DetailLine[] = [
    ...(startedAt ? [{ text: fr.delivery.started(startedAt), icon: 'clock' as const }] : []),
    ...(duration !== null ? [{ text: fr.delivery.duration(duration), icon: 'timer' as const }] : []),
    ...(articles.length > 0 ? [{ text: fr.driver.ui.stop.articles(articles), icon: 'boxes' as const }] : []),
    ...(service.requestedFrom ? [{ text: fr.delivery.window(service.requestedFrom, service.requestedTo), icon: 'calendar' as const }] : []),
  ]
  const outcomeOpen = <Button label={fr.driver.ui.stop.closeService} icon="clipboard" size="sm" variant={main === 'close' ? 'secondary' : 'tertiary'} inline onPress={() => setClosing(true)} testID={`outcome-open-${service.id}`} />

  return (
    <ServiceFrame
      name={service.name ?? ''}
      status={{ label: label(shown), tone: final ? 'neutral' : tone }}
      instructions={service.instructions}
      details={details}
      tone={service.refused !== null ? 'danger' : undefined}
      testID={`service-${service.id}`}
    >
      {pending ? <StageBadge stage="device" label={service.pendingStatus ? fr.delivery.outcomePending(label(service.pendingStatus)) : fr.driver.ui.stop.pendingGesture} /> : null}
      {service.refused !== null ? <Text style={[styles.refused, { color: palette.danger }]}>{fr.delivery.refused(service.refused)}</Text> : null}
      {noOutcome ? <Text style={[styles.muted, { color: palette.muted }]}>{fr.delivery.noOutcome}</Text> : null}
      {main !== null || canClose ? (
        <View style={styles.actions}>
          {main === 'start' ? <Button label={fr.delivery.start} icon="timer" size="sm" variant="secondary" inline onPress={onStart} testID={`start-${service.id}`} /> : null}
          {main === 'end' ? <Button label={fr.delivery.end} icon="check" size="sm" variant="secondary" inline onPress={onEnd} testID={`end-${service.id}`} /> : null}
          {canClose ? outcomeOpen : null}
        </View>
      ) : null}
      {canClose ? <OutcomeSheet service={service} visible={closing} offered={offered} referentials={referentials} label={label} onClose={onClose} onDismiss={() => setClosing(false)} /> : null}
    </ServiceFrame>
  )
}

const styles = StyleSheet.create({
  refused: { ...type.small },
  muted: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
