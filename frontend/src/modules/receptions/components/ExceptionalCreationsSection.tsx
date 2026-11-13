import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import {
  useCreateExceptionalPackage,
  useExceptionalCreations,
  useLinkPackageExceptionally,
  useReceptionExceptions,
} from '../hooks/useExceptionalCreations'
import type { ReceptionException } from '../types/exceptional'
import { ExceptionalCreationsHistory } from './ExceptionalCreationsHistory'
import { ExceptionalLinkDialog } from './ExceptionalLinkDialog'
import { ExceptionalPackageDialog, type ReportedUnknown } from './ExceptionalPackageDialog'
import { UnknownPackageReports } from './UnknownPackageReports'

interface ExceptionalCreationsSectionProps {
  receptionId: string
  customerId: string | undefined
  closed: boolean
}

type Opened = { kind: 'package' | 'link'; reported: ReportedUnknown | null } | null

/**
 * Créations exceptionnelles d'une réception : colis inconnus signalés à traiter,
 * gestes gardés par leur droit (créer un colis, associer un colis existant), et
 * l'historique. Rien ici n'est déclenché par un scan.
 */
export function ExceptionalCreationsSection({ receptionId, customerId, closed }: ExceptionalCreationsSectionProps) {
  const { t } = useTranslation()
  const canCreate = usePermission('packages.create_exceptional') && !closed
  const canLink = usePermission('packages.link_order_exceptional') && !closed
  const canResolve = usePermission('receptions.resolve_exceptions')
  const creations = useExceptionalCreations(receptionId)
  const exceptions = useReceptionExceptions(receptionId)
  const createPackage = useCreateExceptionalPackage(receptionId)
  const linkPackage = useLinkPackageExceptionally(receptionId)
  const [opened, setOpened] = useState<Opened>(null)

  const handled = new Set((creations.data ?? []).map((row) => row.receptionExceptionId))
  const pending = (exceptions.data ?? []).filter(
    (row) => !handled.has(row.id) && (row.status === 'open' || row.resolution === 'exceptional_creation'),
  )
  const fromReport = (kind: 'package' | 'link') => (row: ReceptionException) => setOpened({ kind, reported: { code: row.code, exceptionId: row.id } })
  const close = () => setOpened(null)

  return (
    <SectionCard
      title={t('receptions.exceptional.title')}
      description={t('receptions.exceptional.sectionDescription')}
      actions={canCreate || canLink ? (
        <>
          {canLink ? <Button variant="outline" onClick={() => setOpened({ kind: 'link', reported: null })}>{t('receptions.exceptional.linkAction')}</Button> : null}
          {canCreate ? <Button variant="outline" onClick={() => setOpened({ kind: 'package', reported: null })}>{t('receptions.exceptional.action')}</Button> : null}
        </>
      ) : null}
    >
      <div className="flex flex-col gap-4">
        <UnknownPackageReports
          rows={pending}
          onCreate={canCreate && canResolve ? fromReport('package') : undefined}
          onLink={canLink && canResolve ? fromReport('link') : undefined}
        />
        <ExceptionalCreationsHistory rows={creations.data ?? []} />
      </div>

      <ExceptionalPackageDialog
        key={`package-${opened?.reported?.exceptionId ?? 'none'}-${opened?.kind === 'package'}`}
        open={opened?.kind === 'package'}
        customerId={customerId}
        reported={opened?.kind === 'package' ? opened.reported : null}
        isPending={createPackage.isPending}
        onOpenChange={(open) => (open ? null : close())}
        onSubmit={(payload) => createPackage.mutate(payload, { onSuccess: close })}
      />
      <ExceptionalLinkDialog
        key={`link-${opened?.reported?.exceptionId ?? 'none'}-${opened?.kind === 'link'}`}
        open={opened?.kind === 'link'}
        reported={opened?.kind === 'link' ? opened.reported : null}
        isPending={linkPackage.isPending}
        onOpenChange={(open) => (open ? null : close())}
        onSubmit={(payload) => linkPackage.mutate(payload, { onSuccess: close })}
      />
    </SectionCard>
  )
}
