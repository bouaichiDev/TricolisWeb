import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'

import { StatusBadge } from '@/shared/components/data/StatusBadge'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { DetailSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { DetailField } from '@/shared/components/layout/DetailField'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { CheckPackageDialog } from '../components/CheckPackageDialog'
import { CloseReceptionDialog } from '../components/CloseReceptionDialog'
import { ExceptionalCreationsSection } from '../components/ExceptionalCreationsSection'
import { ReopenReceptionDialog } from '../components/ReopenReceptionDialog'
import { ReceptionPackagesTable } from '../components/ReceptionPackagesTable'
import { ScanInput } from '../components/ScanInput'
import { useCheckPackage, useCloseReception, useReception, useReceptionPackages, useReopenReception } from '../hooks/useReceptions'
import type { ReceptionPackage } from '../types/reception'

const CLOSED = ['closed', 'partial']

/**
 * Une réception : progression, scan, constat colis par colis, clôture.
 * Un scan constate « reçu intact » ; endommagé et manquant passent par le
 * dialogue de constat. Le scan ne crée rien : les créations exceptionnelles
 * (colis sans fiche, association) sont un geste distinct, gardé et motivé.
 */
export function ReceptionDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams<{ id: string }>()
  const canCheck = usePermission('receptions.check')
  const canClose = usePermission('receptions.close')
  const canRefuse = usePermission('receptions.refuse')
  const reception = useReception(id)
  const packages = useReceptionPackages(id)
  const check = useCheckPackage(id)
  const close = useCloseReception(id)
  const reopen = useReopenReception(id)
  const [checking, setChecking] = useState<ReceptionPackage | null>(null)
  const [closing, setClosing] = useState(false)
  const [reopening, setReopening] = useState(false)

  if (reception.isPending) return <DetailSkeleton />
  if (reception.error) return <ErrorState error={reception.error} onRetry={() => void reception.refetch()} />

  const data = reception.data
  const counts = data.counts ?? { total: 0, expected: 0, received: 0, missing: 0, damaged: 0 }
  const closed = CLOSED.includes(data.status)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={data.displayNumber}
        description={`${data.customer?.name ?? ''} · ${data.depot?.name ?? ''}`}
        actions={canClose ? (
          closed
            ? <Button variant="outline" onClick={() => setReopening(true)}>{t('receptions.reopen.action')}</Button>
            : <Button onClick={() => setClosing(true)}>{t('receptions.close.action')}</Button>
        ) : null}
      />

      <SectionCard title={t('receptions.sections.progress')}>
        <dl className="grid gap-x-8 sm:grid-cols-5">
          <DetailField label={t('receptions.fields.status')}><StatusBadge status={data.status} source="reception" /></DetailField>
          <DetailField label={t('receptions.fields.progress')}>{`${counts.total - counts.expected} / ${counts.total}`}</DetailField>
          <DetailField label={t('receptions.presence.received')}>{counts.received}</DetailField>
          <DetailField label={t('receptions.presence.missing')}>{counts.missing}</DetailField>
          {counts.refused ? <DetailField label={t('receptions.condition.refused')}>{counts.refused}</DetailField> : null}
          <DetailField label={t('receptions.condition.damaged')}>{counts.damaged}</DetailField>
        </dl>
      </SectionCard>

      <SectionCard title={t('receptions.sections.packages')}>
        <div className="flex flex-col gap-4">
          {canCheck && !closed ? (
            <ScanInput busy={check.isPending} onScan={(barcode) => check.mutate({ packageBarcode: barcode, presence: 'received', condition: 'intact' })} />
          ) : null}
          <ReceptionPackagesTable
            rows={packages.data ?? []}
            isLoading={packages.isPending}
            error={packages.error}
            onRetry={() => void packages.refetch()}
            onCheck={canCheck && !closed ? setChecking : undefined}
          />
        </div>
      </SectionCard>

      <ExceptionalCreationsSection receptionId={data.id} customerId={data.customer?.id} closed={closed} />

      <CheckPackageDialog
        key={checking?.id ?? 'none'}
        link={checking}
        canRefuse={canRefuse}
        isPending={check.isPending}
        onClose={() => setChecking(null)}
        onSubmit={(payload) => check.mutate(payload, { onSettled: () => setChecking(null) })}
      />
      <CloseReceptionDialog
        open={closing}
        pending={counts.expected}
        isPending={close.isPending}
        onOpenChange={setClosing}
        onConfirm={(partial, reason) => close.mutate({ partial, reason }, { onSuccess: () => setClosing(false) })}
      />
      <ReopenReceptionDialog
        open={reopening}
        isPending={reopen.isPending}
        onOpenChange={setReopening}
        onConfirm={(reason) => reopen.mutate(reason, { onSuccess: () => setReopening(false) })}
      />
    </div>
  )
}
