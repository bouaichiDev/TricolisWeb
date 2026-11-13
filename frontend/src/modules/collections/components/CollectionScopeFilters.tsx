import { useTranslation } from 'react-i18next'

import { useDriverOptions, useFilterProviderOptions } from '@/modules/driverTimes/hooks/useDriverTimeOptions'
import { useCustomerOptions } from '@/modules/orders/hooks/useOrderScope'
import { useCustomerOrderOptions } from '@/modules/stock/hooks/useOrderLineOptions'
import { AsyncSelect, type AsyncOption } from '@/shared/components/form/AsyncSelect'
import { usePermissions } from '@/shared/hooks/usePermission'

import type { CollectionFilters } from '../types/collection'

/** `all` plutôt qu'une chaîne vide : `SelectItem` de Radix la refuse. */
const ALL = 'all'

type Patch = (patch: Partial<CollectionFilters>) => void

interface PickProps {
  label: string
  value?: string
  options: AsyncOption[]
  isLoading?: boolean
  disabled?: boolean
  description?: string
  onPick: (value: string | undefined) => void
}

function Pick({ label, value, options, isLoading, disabled, description, onPick }: PickProps) {
  const { t } = useTranslation()

  return (
    <AsyncSelect
      label={label}
      value={value ?? ALL}
      onChange={(next) => onPick(next === ALL ? undefined : next)}
      options={[{ value: ALL, label: t('common.all') }, ...options]}
      isLoading={isLoading}
      disabled={disabled}
      description={description}
    />
  )
}

function CustomerFilter({ filters, onChange }: { filters: CollectionFilters; onChange: Patch }) {
  const { t } = useTranslation()
  const customers = useCustomerOptions('')

  return <Pick label={t('collections.fields.customer')} value={filters.customerId} options={customers.options} isLoading={customers.isLoading} onPick={(customerId) => onChange({ customerId, orderId: undefined })} />
}

/** Les commandes du client choisi : sans client, rien à proposer. */
function OrderFilter({ filters, onChange }: { filters: CollectionFilters; onChange: Patch }) {
  const { t } = useTranslation()
  const orders = useCustomerOrderOptions(filters.customerId ?? '')

  return (
    <Pick
      label={t('collections.fields.order')}
      value={filters.orderId}
      options={orders.options}
      isLoading={orders.isLoading}
      disabled={!filters.customerId}
      description={filters.customerId ? undefined : t('collections.filters.orderNeedsCustomer')}
      onPick={(orderId) => onChange({ orderId })}
    />
  )
}

function DriverFilter({ filters, onChange }: { filters: CollectionFilters; onChange: Patch }) {
  const { t } = useTranslation()
  const drivers = useDriverOptions(filters.providerId)

  return <Pick label={t('collections.fields.driver')} value={filters.driverId} options={drivers.options} isLoading={drivers.isLoading} onPick={(driverId) => onChange({ driverId })} />
}

function ProviderFilter({ filters, onChange }: { filters: CollectionFilters; onChange: Patch }) {
  const { t } = useTranslation()
  const providers = useFilterProviderOptions()

  return <Pick label={t('collections.fields.provider')} value={filters.providerId} options={providers.options} isLoading={providers.isLoading} onPick={(providerId) => onChange({ providerId })} />
}

/** Chaque liste n'est montée qu'avec la permission de la lire : sinon un 403 à chaque ouverture. */
export function CollectionScopeFilters({ filters, onChange }: { filters: CollectionFilters; onChange: Patch }) {
  const { has } = usePermissions()

  return (
    <>
      {has('customers.view') ? <CustomerFilter filters={filters} onChange={onChange} /> : null}
      {has('orders.view') ? <OrderFilter filters={filters} onChange={onChange} /> : null}
      {has('drivers.view') ? <DriverFilter filters={filters} onChange={onChange} /> : null}
      {has('providers.view') ? <ProviderFilter filters={filters} onChange={onChange} /> : null}
    </>
  )
}
