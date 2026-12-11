import { Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { ResourceCostsTab } from '@/modules/resources/components/ResourceCostsTab'
import { ResourceHistoryTab } from '@/modules/resources/components/ResourceHistoryTab'
import { ResourceAvailabilityTab } from '@/modules/resources/components/ResourceAvailabilityTab'
import { ResourceCapacitiesTab } from '@/modules/resources/components/ResourceCapacitiesTab'
import { ResourceQualificationsTab } from '@/modules/resources/components/ResourceQualificationsTab'
import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { DetailSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'

import { useTrailer } from '../hooks/useTrailers'

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{children}</dd>
    </div>
  )
}

/** Fiche d'une remorque. */
export function TrailerDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()

  const { data: trailer, isPending, error, refetch } = useTrailer(id)

  if (isPending) return <DetailSkeleton />
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />
  if (!trailer) return null

  const value = (amount: number | string | null | undefined, unit: string) =>
    amount === null || amount === undefined ? '—' : `${amount} ${unit}`

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={trailer.code}
        description={trailer.registrationNumber}
        actions={
          <PermissionGuard permission="trailers.update">
            <Button asChild variant="outline">
              <Link to={`/trailers/${trailer.id}/edit`}>
                <Pencil className="size-4" aria-hidden />
                {t('common.edit')}
              </Link>
            </Button>
          </PermissionGuard>
        }
      />

      <SectionCard title={t('trailers.identity')}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Item label={t('trailers.fields.provider')}>
            {trailer.providerId === null ? t('trailers.ownTrailer') : (
              <Link to={`/providers/${trailer.providerId}`} className="text-primary hover:underline">
                {trailer.provider?.name ?? trailer.providerId}
              </Link>
            )}
          </Item>
          <Item label={t('trailers.fields.trailerType')}>{trailer.trailerType?.name ?? '—'}</Item>
          <Item label={t('fleet.fields.couplingType')}>{t(`fleet.coupling.${trailer.couplingType}`)}</Item>
          <Item label={t('trailers.fields.status')}>
            <StatusBadge status={trailer.status} source="trailer" />
          </Item>
        </dl>
      </SectionCard>

      <SectionCard title={t('trailers.capacities')}>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Item label={t('trailers.fields.payloadCapacity')}>{value(trailer.payloadCapacity, 'kg')}</Item>
          <Item label={t('trailers.fields.volumeCapacity')}>{value(trailer.volumeCapacity, 'm³')}</Item>
          <Item label={t('trailers.fields.palletCapacity')}>{trailer.palletCapacity}</Item>
        </dl>
      </SectionCard>

      <SectionCard title={t('fleet.dimensions')}>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Item label={t('fleet.fields.grossWeightKg')}>{value(trailer.grossWeightKg, 'kg')}</Item>
          <Item label={t('fleet.fields.lengthM')}>{value(trailer.lengthM, 'm')}</Item>
          <Item label={t('fleet.fields.widthM')}>{value(trailer.widthM, 'm')}</Item>
          <Item label={t('fleet.fields.heightM')}>{value(trailer.heightM, 'm')}</Item>
          <Item label={t('fleet.fields.floorLengthM')}>{value(trailer.floorLengthM, 'm')}</Item>
        </dl>
      </SectionCard>

      <ResourceQualificationsTab resourceType="trailer" resourceId={trailer.id} />
      <ResourceCapacitiesTab resourceType="trailer" resourceId={trailer.id} />
      <ResourceAvailabilityTab resourceType="trailer" resourceId={trailer.id} />
      <ResourceCostsTab resourceType="trailer" resourceId={trailer.id} />
      <ResourceHistoryTab resourceType="trailer" resourceId={trailer.id} />
    </div>
  )
}
