import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { LayoutGrid, List, Plus } from 'lucide-react'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { Button } from '@/shared/components/ui/button'

export type TourListView = 'list' | 'board'

interface TourListActionsProps {
  view: TourListView
  onViewChange: (view: TourListView) => void
}

/** Bascule entre colonnes et tableau, et création d'une tournée. */
export function TourListActions({ view, onViewChange }: TourListActionsProps) {
  const { t } = useTranslation()

  return (
    <span className="flex gap-1">
      <Button
        type="button"
        variant={view === 'board' ? 'secondary' : 'ghost'}
        size="icon"
        title={t('tours.viewBoard')}
        aria-label={t('tours.viewBoard')}
        aria-pressed={view === 'board'}
        onClick={() => onViewChange('board')}
      >
        <LayoutGrid className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        variant={view === 'list' ? 'secondary' : 'ghost'}
        size="icon"
        title={t('tours.viewList')}
        aria-label={t('tours.viewList')}
        aria-pressed={view === 'list'}
        onClick={() => onViewChange('list')}
      >
        <List className="size-4" aria-hidden />
      </Button>

      <PermissionGuard permission="tours.create">
        <Button asChild className="ml-2">
          <Link to="/tours/create">
            <Plus className="size-4" aria-hidden />
            {t('tours.create')}
          </Link>
        </Button>
      </PermissionGuard>
    </span>
  )
}
