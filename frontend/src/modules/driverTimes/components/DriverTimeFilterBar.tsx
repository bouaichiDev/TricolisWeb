import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import { useDriverOptions, useFilterProviderOptions, useFilterTourOptions } from '../hooks/useDriverTimeOptions'
import type { DriverTimeFilters, DriverTimesSettings } from '../types/driverTime'

const ALL = 'all'

interface DriverTimeFilterBarProps {
  filters: DriverTimeFilters
  settings?: DriverTimesSettings
  onChange: (patch: Partial<DriverTimeFilters>) => void
}

/**
 * Les filtres de l'écran, ceux que `GET /driver-activities` accepte. Le fournisseur
 * et la tournée ne s'affichent qu'avec le droit de les lister : un filtre vide
 * laisserait croire qu'il n'y en a aucun. `all` plutôt qu'une chaîne vide : `SelectItem`
 * de Radix la refuse.
 */
export function DriverTimeFilterBar({ filters, settings, onChange }: DriverTimeFilterBarProps) {
  const { t } = useTranslation()
  const drivers = useDriverOptions(filters.providerId)
  const providers = useFilterProviderOptions()
  const tours = useFilterTourOptions(filters.from, filters.to)
  const all = { value: ALL, label: t('common.all') }
  const pick = (value: string) => (value === ALL ? undefined : value)
  const fromId = useId()
  const toId = useId()
  const anomalyId = useId()
  const truncated = [
    { label: t('driverTimes.filters.provider'), list: providers.truncated },
    { label: t('driverTimes.filters.driver'), list: drivers.truncated },
    { label: t('driverTimes.filters.tour'), list: tours.truncated },
  ]

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fromId}>{t('driverTimes.filters.from')}</Label>
          <Input id={fromId} type="date" value={filters.from} onChange={(event) => event.target.value && onChange({ from: event.target.value })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={toId}>{t('driverTimes.filters.to')}</Label>
          <Input id={toId} type="date" value={filters.to} onChange={(event) => event.target.value && onChange({ to: event.target.value })} />
        </div>
        {providers.enabled ? (
          <AsyncSelect
            label={t('driverTimes.filters.provider')}
            value={filters.providerId ?? ALL}
            // Le chauffeur choisi peut ne pas être de ce fournisseur : il tombe avec.
            onChange={(value) => onChange({ providerId: pick(value), driverId: undefined })}
            options={[all, ...providers.options]}
            isLoading={providers.isLoading}
          />
        ) : null}
        <AsyncSelect
          label={t('driverTimes.filters.driver')}
          value={filters.driverId ?? ALL}
          onChange={(value) => onChange({ driverId: pick(value) })}
          options={[all, ...drivers.options]}
          isLoading={drivers.isLoading}
        />
        {tours.enabled ? (
          <AsyncSelect
            label={t('driverTimes.filters.tour')}
            value={filters.tourId ?? ALL}
            onChange={(value) => onChange({ tourId: pick(value) })}
            options={[all, ...tours.options]}
            isLoading={tours.isLoading}
          />
        ) : null}
        <AsyncSelect
          label={t('driverTimes.filters.type')}
          value={filters.type ?? ALL}
          onChange={(value) => onChange({ type: pick(value) })}
          options={[all, ...(settings?.types ?? []).map((type) => ({ value: type.code, label: type.label }))]}
        />
      </div>

      {truncated.map(({ label, list }) => (list ? <p key={label} role="status" className="text-xs text-warning">{t('driverTimes.filters.truncated', { label, shown: list.shown, total: list.total })}</p> : null))}

      <div className="flex items-start gap-3">
        <Checkbox
          id={anomalyId}
          checked={filters.anomaly}
          onCheckedChange={(checked) => onChange({ anomaly: checked === true })}
          aria-describedby={`${anomalyId}-hint`}
        />
        <div className="grid gap-1">
          <Label htmlFor={anomalyId} className="font-normal">{t('driverTimes.filters.anomalies')}</Label>
          <p id={`${anomalyId}-hint`} className="text-xs text-muted-foreground">{t('driverTimes.filters.anomaliesHint')}</p>
        </div>
      </div>
    </div>
  )
}
