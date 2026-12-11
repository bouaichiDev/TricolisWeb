import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { SearchInput } from '@/shared/components/data/SearchInput'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { PackageAnomalyFilters, PackageAnomalySettings } from '../types/packageAnomaly'

const ALL = 'all'

interface AnomalyFilterBarProps {
  filters: PackageAnomalyFilters
  settings?: PackageAnomalySettings
  onChange: (patch: Partial<PackageAnomalyFilters>) => void
}

/**
 * Recherche et filtres de `GET /package-anomalies`. Dépôts et tournées viennent des réglages de
 * l'écran : ceux qui ont une anomalie, sans demander `depots.view` ni `tours.view`. `all` plutôt
 * qu'une chaîne vide : `SelectItem` de Radix la refuse.
 */
export function AnomalyFilterBar({ filters, settings, onChange }: AnomalyFilterBarProps) {
  const { t } = useTranslation()
  const fromId = useId()
  const toId = useId()
  const all = { value: ALL, label: t('common.all') }
  const pick = (value: string) => (value === ALL ? undefined : value)

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <SearchInput
        value={filters.search ?? ''}
        onChange={(search) => onChange({ search: search === '' ? undefined : search })}
        label={t('packageAnomalies.filters.search')}
        placeholder={t('packageAnomalies.filters.searchPlaceholder')}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <AsyncSelect
          label={t('packageAnomalies.fields.status')}
          value={filters.status ?? ALL}
          onChange={(value) => onChange({ status: pick(value) })}
          options={[all, ...(settings?.statuses ?? []).map((status) => ({ value: status.code, label: status.label }))]}
        />
        <AsyncSelect
          label={t('packageAnomalies.fields.type')}
          value={filters.type ?? ALL}
          onChange={(value) => onChange({ type: pick(value) })}
          options={[all, ...(settings?.types ?? []).map((type) => ({ value: type.code, label: type.label }))]}
        />
        <AsyncSelect
          label={t('packageAnomalies.fields.depot')}
          value={filters.depotId ?? ALL}
          onChange={(value) => onChange({ depotId: pick(value) })}
          options={[all, ...(settings?.depots ?? []).map((depot) => ({ value: depot.id, label: depot.name }))]}
        />
        <AsyncSelect
          label={t('packageAnomalies.fields.tour')}
          value={filters.tourId ?? ALL}
          onChange={(value) => onChange({ tourId: pick(value) })}
          options={[all, ...(settings?.tours ?? []).map((tour) => ({ value: tour.id, label: tour.tourNumber }))]}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor={fromId}>{t('packageAnomalies.filters.from')}</Label>
          <Input id={fromId} type="date" value={filters.from ?? ''} onChange={(event) => onChange({ from: event.target.value || undefined })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={toId}>{t('packageAnomalies.filters.to')}</Label>
          <Input id={toId} type="date" value={filters.to ?? ''} onChange={(event) => onChange({ to: event.target.value || undefined })} />
        </div>
      </div>
    </div>
  )
}
