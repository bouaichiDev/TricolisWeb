import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { serviceState } from '@/driver/delivery/serviceState'
import type { ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Button, type DetailLine, ServiceCard as ServiceFrame, spacing, StageBadge, Text, type Tone, type, usePalette } from '@/ui'

import { CollectionBlock } from './CollectionBlock'
import { OutcomeSheet } from './OutcomeSheet'

const t = fr.stopUi.services

interface ServiceCardProps {
  service: ServiceView
  reached: boolean
  /** La clôture de la tournée attend l'envoi : plus de fin de prestation à saisir. */
  locked?: boolean
  referentials: Referentials | null
  outcomes: string[]
  /** Les colis de cet arrêt que ce service prend en charge. */
  packages?: number
  label: (code: string) => string
  onStart: () => void
  onEnd: () => void
  onClose: (status: string, reason: string | null) => Promise<void>
  /** Le compte a le droit de déclarer un encaissement. */
  canCollect?: boolean
  onCollect?: () => void
}

/**
 * Une prestation de l'arrêt, du catalogue tel qu'il est configuré : commande, contact, statut, heures, articles, et le seul geste à faire maintenant. Les issues sont
 * dans une feuille ; le statut du service ne dépend pas de la livraison des colis. En cours, c'est `RunningService` qui la montre. Preuve et réclamations : `ProofClaims`.
 */
export function ServiceCard({ service, reached, locked = false, referentials, outcomes, packages = 0, label, onStart, onEnd, onClose, canCollect = false, onCollect }: ServiceCardProps) {
  const palette = usePalette()
  const [closing, setClosing] = useState(false)
  const [showArticles, setShowArticles] = useState(false)
  const { shown, final, offered, startedAt, duration, main, canClose, noOutcome } = serviceState(service, { reached, locked, referentials, outcomes })
  const pending = service.pendingStart !== null || service.pendingEnd !== null || service.pendingStatus !== null
  const tone: Tone = service.refused !== null ? 'danger' : startedAt && !final ? 'info' : 'neutral'
  const articles = service.articles ?? []
  const order = service.order as { number?: string | null } | null | undefined
  const planned = service.plannedMinutes as number | null | undefined
  const contact = service.contacts.find((entry) => (entry as { primary?: boolean }).primary) ?? service.contacts[0]
  const untrusted = service.execution?.durationSource === 'server'
  const details: DetailLine[] = [
    ...(order?.number ? [{ text: fr.stopUi.people.order(order.number), icon: 'clipboard' as const }] : []),
    ...(contact ? [{ text: contact.phone ? `${contact.name}, ${contact.phone}` : contact.name, icon: 'user' as const }] : []),
    ...(service.requestedFrom ? [{ text: fr.delivery.window(service.requestedFrom, service.requestedTo), icon: 'calendar' as const }] : []),
    ...(startedAt ? [{ text: fr.delivery.started(startedAt), icon: 'clock' as const }] : []),
    ...(duration !== null ? [{ text: untrusted ? t.actualServer(duration) : t.actual(duration), icon: 'timer' as const, tone: untrusted ? 'warning' as const : undefined }] : []),
    ...(duration === null && planned ? [{ text: t.planned(planned), icon: 'timer' as const }] : []),
    ...(packages > 0 ? [{ text: t.packages(packages), icon: 'package' as const }] : []),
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
      {articles.length > 0 ? (
        <>
          <Button label={showArticles ? t.hideArticles : t.articles(articles.length)} icon="boxes" size="sm" variant="tertiary" inline onPress={() => setShowArticles(!showArticles)} testID={`articles-${service.id}`} />
          {showArticles ? articles.map((article) => <Text key={article.orderLineId} style={[styles.article, { color: palette.text }]}>{t.quantity(article.name ?? article.articleCode ?? '', article.quantity)}</Text>) : null}
        </>
      ) : null}
      {service.collection ? <CollectionBlock serviceId={service.id} collection={service.collection} canDeclare={canCollect && reached && !locked && service.collection.remainingHere > 0} onDeclare={() => onCollect?.()} /> : null}
      {pending ? <StageBadge stage="device" label={service.pendingStatus ? fr.delivery.outcomePending(label(service.pendingStatus)) : fr.driver.ui.stop.pendingGesture} /> : null}
      {service.refused !== null ? <Text style={[styles.refused, { color: palette.danger }]}>{fr.delivery.refused(service.refused)}</Text> : null}
      {noOutcome ? <Text style={[styles.muted, { color: palette.muted }]}>{fr.delivery.noOutcome}</Text> : null}
      {main !== null || canClose ? (
        <View style={styles.actions}>
          {main === 'start' ? <Button label={fr.delivery.start} icon="timer" size="sm" inline onPress={onStart} testID={`start-${service.id}`} /> : null}
          {main === 'end' ? <Button label={fr.delivery.end} icon="check" size="sm" variant="secondary" inline onPress={onEnd} testID={`end-${service.id}`} /> : null}
          {canClose ? outcomeOpen : null}
        </View>
      ) : null}
      {canClose ? <OutcomeSheet service={service} visible={closing} offered={offered} referentials={referentials} label={label} onClose={onClose} onDismiss={() => setClosing(false)} /> : null}
    </ServiceFrame>
  )
}

const styles = StyleSheet.create({
  article: { ...type.small },
  refused: { ...type.small },
  muted: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
