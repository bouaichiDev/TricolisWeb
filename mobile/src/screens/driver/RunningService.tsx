import { useEffect, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { type ChronoAnomaly, chronoReading } from '@/driver/resume/chrono'
import type { ServiceView } from '@/driver/delivery/types'
import { formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices } from '@/runtime/AppProvider'
import { Button, ChronoDigits, family, Icon, radius, spacing, Text, type, usePalette } from '@/ui'

const t = fr.stopUi

/** Une lecture par seconde, seulement écran allumé et application au premier plan. Le temps vient du début enregistré, pas de ce compteur. */
export function useSecondTick(): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const start = () => {
      setNow(Date.now())
      timer ??= setInterval(() => setNow(Date.now()), 1000)
    }
    const stop = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
    }
    start()
    const subscription = AppState.addEventListener('change', (status) => (status === 'active' ? start() : stop()))
    return () => { stop(); subscription.remove() }
  }, [])

  return now
}

const anomalyText = (anomaly: ChronoAnomaly, skewMs: number | null) => {
  if (anomaly === 'future') return t.chrono.future
  if (anomaly === 'long') return t.chrono.long
  return t.chrono.skew(Math.round(Math.abs(skewMs ?? 0) / 60_000))
}

interface RunningServiceProps {
  service: ServiceView
  startedAt: string
  /** La clôture de la tournée attend l'envoi : plus de fin à saisir. */
  locked?: boolean
  onEnd: () => void
}

/**
 * La prestation en cours : ce qu'on regarde d'abord en arrivant sur l'arrêt, en plein jour, à bout de bras. Le chronomètre, le début et s'il est confirmé,
 * les articles à portée d'œil, et le seul geste qui compte.
 */
export function RunningService({ service, startedAt, locked = false, onEnd }: RunningServiceProps) {
  const palette = usePalette()
  const { clock } = useServices()
  const now = useSecondTick()
  const skewMs = clock.skewMs()
  const reading = chronoReading(startedAt, now, skewMs)
  const provisional = service.execution?.startedAt == null
  const number = (service.order as { number?: string | null } | null | undefined)?.number

  return (
    <View style={[styles.plate, { backgroundColor: palette.anthracite }]} testID={`running-${service.id}`}>
      <View style={styles.head}>
        <View style={styles.grow}>
          <Text style={[type.heading, { color: palette.onAnthracite }]}>{service.name ?? ''}</Text>
          {number ? <Text style={[type.small, { color: palette.plateMuted }]}>{t.people.order(number)}</Text> : null}
        </View>
        <View style={[styles.badge, { borderColor: palette.signal }]}>
          <Icon name="timer" size={14} color={palette.signal} />
          <Text style={[type.caption, { color: palette.signal, fontFamily: family.semibold }]}>{t.services.running}</Text>
        </View>
      </View>

      {/* Le chiffre qui défile est caché à l'accessibilité : une annonce par seconde noierait le lecteur d'écran et empêcherait l'écran de se stabiliser. */}
      <View accessible accessibilityLabel={t.chrono.spoken(Math.floor(reading.seconds / 60))} testID={`chrono-${service.id}`}>
        <Text style={[type.caption, { color: palette.plateMuted }]}>{t.chrono.label}</Text>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <ChronoDigits text={reading.text} color={reading.anomaly === null ? palette.onAnthracite : palette.plateWarning} />
        </View>
      </View>
      <Text style={[type.small, { color: palette.plateMuted }]}>{t.services.startedAt(formatTime(startedAt))}</Text>
      <View style={styles.stage}>
        <Icon name={provisional ? 'smartphone' : 'server'} size={14} color={provisional ? palette.plateWarning : palette.plateMuted} />
        <Text style={[type.small, styles.grow, { color: provisional ? palette.plateWarning : palette.plateMuted }]} testID={`chrono-stage-${service.id}`}>{provisional ? t.services.provisional : t.services.confirmed}</Text>
      </View>
      {reading.anomaly !== null ? <Text style={[type.small, { color: palette.plateWarning }]} testID={`chrono-anomaly-${service.id}`}>{anomalyText(reading.anomaly, skewMs)}</Text> : null}

      {(service.articles ?? []).length > 0 ? (
        <View style={[styles.articles, { borderTopColor: palette.plateRest }]}>
          {(service.articles ?? []).map((article) => (
            <Text key={article.orderLineId} style={[type.small, { color: palette.onAnthracite }]}>{t.services.quantity(article.name ?? article.articleCode ?? '', article.quantity)}</Text>
          ))}
        </View>
      ) : null}
      {service.instructions ? <Text style={[type.small, { color: palette.plateWarning }]}>{service.instructions}</Text> : null}
      {service.pendingEnd === null && !locked ? <Button label={t.services.end} icon="check" variant="plate" size="lg" onPress={onEnd} testID={`end-${service.id}`} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  plate: { padding: spacing.lg, gap: spacing.sm, borderRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  grow: { flex: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderWidth: 1, borderRadius: radius.pill },
  stage: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  articles: { gap: spacing.xxs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
})
