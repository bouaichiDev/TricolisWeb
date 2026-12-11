import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { SearchInput } from '@/shared/components/data/SearchInput'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'

import type { CollectionFilters, CollectionSettings, PeriodField } from '../types/collection'
import { CollectionScopeFilters } from './CollectionScopeFilters'

const ALL = 'all'
const FLAGS = ['pendingReview', 'gap', 'possibleDuplicate'] as const

interface CollectionFilterBarProps {
  filters: CollectionFilters
  settings?: CollectionSettings
  onChange: (patch: Partial<CollectionFilters>) => void
}

function Flag({ name, checked, onChange }: { name: (typeof FLAGS)[number]; checked: boolean; onChange: (checked: boolean) => void }) {
  const { t } = useTranslation()
  const id = useId()

  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)} />
      <Label htmlFor={id} className="font-normal">{t(`collections.flags.${name}`)}</Label>
    </div>
  )
}

/** Recherche et filtres de `GET /collections`, repris tels quels par `GET /collections/summary`. */
export function CollectionFilterBar({ filters, settings, onChange }: CollectionFilterBarProps) {
  const { t } = useTranslation()
  const fromId = useId()
  const toId = useId()
  const statuses = settings?.statuses.length ? settings.statuses : [
    { code: 'pending', label: t('collections.status.pending') },
    { code: 'settled', label: t('collections.status.settled') },
  ]

  return (
    <div className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <SearchInput
        value={filters.search ?? ''}
        onChange={(search) => onChange({ search: search === '' ? undefined : search })}
        label={t('collections.filters.search')}
        placeholder={t('collections.filters.searchPlaceholder')}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CollectionScopeFilters filters={filters} onChange={onChange} />
        <AsyncSelect
          label={t('collections.fields.status')}
          value={filters.status ?? ALL}
          onChange={(value) => onChange({ status: value === ALL ? undefined : value })}
          options={[{ value: ALL, label: t('common.all') }, ...statuses.map((status) => ({ value: status.code, label: status.label }))]}
        />
        <AsyncSelect
          label={t('collections.filters.periodField')}
          value={filters.periodField ?? 'created_at'}
          onChange={(value) => onChange({ periodField: value as PeriodField })}
          options={[
            { value: 'created_at', label: t('collections.filters.createdAt') },
            { value: 'declared_at', label: t('collections.filters.declaredAt') },
          ]}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor={fromId}>{t('collections.filters.from')}</Label>
          <Input id={fromId} type="date" value={filters.from ?? ''} onChange={(event) => onChange({ from: event.target.value || undefined })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={toId}>{t('collections.filters.to')}</Label>
          <Input id={toId} type="date" value={filters.to ?? ''} onChange={(event) => onChange({ to: event.target.value || undefined })} />
        </div>
      </div>
      <div className="flex flex-wrap gap-6">
        {FLAGS.map((name) => (
          <Flag key={name} name={name} checked={filters[name] === true} onChange={(checked) => onChange({ [name]: checked || undefined })} />
        ))}
      </div>
    </div>
  )
}
