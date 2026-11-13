import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'

import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { DetailSkeleton } from '@/shared/components/feedback/LoadingSkeleton'
import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'

import { CollectionAmounts } from '../components/CollectionAmounts'
import { CollectionTimeline } from '../components/CollectionTimeline'
import { DeclarationsTable, type ReviewAction } from '../components/DeclarationsTable'
import { ExpectedCollectionDialog } from '../components/ExpectedCollectionDialog'
import { RejectDeclarationDialog, ValidateDeclarationDialog } from '../components/ReviewDeclarationDialogs'
import { useCollection, useCollectionHistory, useCollectionSettings } from '../hooks/useCollections'
import type { CollectionDeclaration } from '../types/collection'

/**
 * Un encaissement : ses montants, les déclarations du chauffeur avec leurs justificatifs, et
 * l'historique. Un geste n'existe que si la permission est là.
 */
export function CollectionDetailPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams<{ id: string }>()
  const collection = useCollection(id)
  const history = useCollectionHistory(id)
  const settings = useCollectionSettings()
  const canManage = usePermission('collections.manage')
  const canValidate = usePermission('collections.validate')
  const [editing, setEditing] = useState(false)
  const [review, setReview] = useState<{ declaration: CollectionDeclaration; action: ReviewAction } | null>(null)

  if (collection.error) return <ErrorState error={collection.error} onRetry={() => void collection.refetch()} />
  if (collection.isPending) return <DetailSkeleton />

  const current = collection.data
  const close = () => setReview(null)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('collections.detailTitle', { number: current.orderService?.number ?? current.orderService?.orderNumber ?? '' })}
        description={current.orderService?.customerName ?? undefined}
        actions={canManage ? (
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="size-4" aria-hidden />
            {t('collections.actions.editExpected')}
          </Button>
        ) : null}
      />

      <CollectionAmounts collection={current} />
      <DeclarationsTable
        declarations={current.declarations}
        settings={settings.data}
        canReview={canValidate}
        onReview={(declaration, action) => setReview({ declaration, action })}
      />
      <CollectionTimeline entries={history.data ?? []} settings={settings.data} isLoading={history.isPending} />

      {editing ? (
        <ExpectedCollectionDialog orderServiceId={current.orderServiceId} collection={current} currencyCode={current.currencyCode} onClose={() => setEditing(false)} />
      ) : null}
      {review?.action === 'validate' ? <ValidateDeclarationDialog declaration={review.declaration} onClose={close} /> : null}
      {review?.action === 'reject' ? <RejectDeclarationDialog declaration={review.declaration} onClose={close} /> : null}
    </div>
  )
}
