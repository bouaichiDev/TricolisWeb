import { HandCoins } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Button } from '@/shared/components/ui/button'
import { usePermissions } from '@/shared/hooks/usePermission'
import { formatMoney } from '@/shared/utils/format'

import { useOrderCollections } from '../hooks/useCollections'
import { CollectionStatusBadge } from './CollectionBadges'
import { ExpectedCollectionDialog } from './ExpectedCollectionDialog'

interface OrderServiceCollectionProps {
  orderId: string
  orderServiceId: string
  /** Devise de la commande : celle de l'encaissement, non modifiable ici. */
  currencyCode: string | null
}

/**
 * L'encaissement attendu d'un service, depuis la commande. Les encaissements de la commande sont
 * lus une fois (`orderId`, 100 par page) et partagés entre les services. Lecture avec
 * `collections.view`, création et modification avec `collections.manage`.
 */
export function OrderServiceCollection({ orderId, orderServiceId, currencyCode }: OrderServiceCollectionProps) {
  const { t } = useTranslation()
  const { has } = usePermissions()
  const canView = has('collections.view')
  const canManage = has('collections.manage')
  const collections = useOrderCollections(orderId, canView)
  const [editing, setEditing] = useState(false)

  if (!canView) return null

  const collection = collections.data?.get(orderServiceId) ?? null

  return (
    <section aria-label={t('collections.orderService.title')} className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm font-medium">
        <HandCoins className="size-4" aria-hidden />
        {t('collections.orderService.title')}
      </p>
      {collections.isPending ? <p className="text-sm text-muted-foreground">{t('common.loading')}</p> : collections.isError ? (
        <p className="text-sm text-destructive">{t('collections.orderService.error')}</p>
      ) : collection ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t('collections.orderService.expected', { amount: formatMoney(collection.expectedAmount, collection.currencyCode) })}</span>
          <CollectionStatusBadge settled={collection.totals.settled} />
          <Link to={`/billing/collections/${collection.id}`} className="text-primary hover:underline">{t('common.view')}</Link>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('collections.orderService.none')}</p>
      )}
      {canManage && collections.isSuccess ? (
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setEditing(true)}>
          {t(collection ? 'collections.orderService.edit' : 'collections.orderService.create')}
        </Button>
      ) : null}
      {editing ? (
        <ExpectedCollectionDialog orderServiceId={orderServiceId} collection={collection} currencyCode={currencyCode} onClose={() => setEditing(false)} />
      ) : null}
    </section>
  )
}
