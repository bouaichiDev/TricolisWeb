import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { LoaderCircle } from 'lucide-react'

import { PlanningPoolSidebar } from '@/modules/planning/components/PlanningPoolSidebar'
import { DataTable } from '@/shared/components/data/DataTable'
import { BusyOverlay } from '@/shared/components/feedback/BusyOverlay'
import { ErrorState } from '@/shared/components/feedback/ErrorState'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { TourBoard } from '../components/TourBoard'
import { TourDayStats } from '../components/TourDayStats'
import { ALL_CUSTOMERS, TourFilterBar, todayIso } from '../components/TourFilterBar'
import { TourEditDialog } from '../components/TourEditDialog'
import { TourListActions, type TourListView } from '../components/TourListActions'
import { TourMapDialog } from '../components/TourMapDialog'
import { useTourColumns } from '../components/useTourColumns'
import { useBoardPlanning } from '../hooks/useBoardPlanning'
import { useTour, useTourList } from '../hooks/useTours'
import type { Tour, TourFilters } from '../types/tour'

/** Liste des tournées, tous états confondus. */
export function TourListPage() {
  const { t } = useTranslation()

  // Deux lectures d'une meme liste : le tableau pour retrouver une tournee,
  // les colonnes pour les comparer entre elles. Les arrets ne sont demandes
  // que par la seconde, qui seule les montre.
  const [view, setView] = useState<TourListView>('board')

  const [params, setParams] = useSearchParams()
  const linkedTourId = params.get('carte')
  const linkedTour = useTour(linkedTourId)

  // La date est obligatoire : une tournee se lit par jour, et une liste sans
  // date melangerait un mois de preparation. Le jour courant au depart.
  //
  // **Sauf en arrivant du tableau de bord.** Une part de « Tournees par
  // statut » compte les tournees de son statut sur la periode regardee, pas
  // celles d'aujourd'hui : garder le jour courant aurait ouvert une liste bien
  // plus courte que la part cliquee, sans que rien ne l'explique. Les bornes
  // viennent alors du lien, et remplacent la date unique.
  const [filters, setFilters] = useState<TourFilters>(() => {
    const status = params.get('status') ?? undefined
    const from = params.get('tourDateFrom') ?? undefined
    const to = params.get('tourDateTo') ?? undefined
    const fromDashboard = status !== undefined || from !== undefined || to !== undefined

    return {
      page: 1,
      perPage: 25,
      sort: 'tour_date',
      direction: 'desc',
      tourDate: fromDashboard ? undefined : todayIso(),
      tourDateFrom: from,
      tourDateTo: to,
      status,
    }
  })

  // Le client ne filtre que le pool : une tournee en dessert plusieurs, et le
  // serveur n'expose aucun filtre client sur `/tours`.
  const [customerId, setCustomerId] = useState(ALL_CUSTOMERS)

  const { data, isPending, isFetching, isPlaceholderData, error, refetch } = useTourList({
    ...filters,
    withStops: view === 'board',
    withStopLoads: view === 'board' ? true : undefined,
    withStats: true,
  })

  const patch = (next: Partial<TourFilters>) =>
    setFilters((current) => ({ ...current, page: 1, ...next }))

  const planning = useBoardPlanning()

  // Une seule tournee brouillon : le bouton du pool sait ou verser sans qu'on
  // ait a la designer. Au-dela, seul le glisser tranche, et les boutons se
  // retirent plutot que de choisir a la place du planificateur.
  const drafts = (isPlaceholderData ? [] : data?.data ?? []).filter((tour) => tour.status === 'draft')
  const soleDraft = drafts.length === 1 ? drafts[0] : undefined

  const columns = useTourColumns()

  // La tournee dont on regarde le trace ; nulle quand la carte est fermee.
  const [mapped, setMapped] = useState<Tour | null>(null)

  // La tournee en cours de modification ; nulle quand la fenetre est fermee.
  const [edited, setEdited] = useState<Tour | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('tours.title')}
        description={t('tours.subtitle')}
        actions={<TourListActions view={view} onViewChange={setView} />}
      />

      <TourFilterBar
        date={filters.tourDate ?? todayIso()}
        onDateChange={(tourDate) => patch({ tourDate, tourDateFrom: undefined, tourDateTo: undefined })}
        customerId={customerId}
        onCustomerChange={setCustomerId}
        search={filters.search ?? ''}
        onSearchChange={(search) => patch({ search: search || undefined })}
        status={filters.status}
        onStatusChange={(status) => patch({ status })}
      />

      {(isFetching || linkedTour.isFetching) && <div role="status" className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
        <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden />
        Chargement des tournées…
      </div>}
      {!isPlaceholderData && data?.meta.statistics && <TourDayStats stats={data.meta.statistics}
        date={filters.tourDate} from={filters.tourDateFrom} to={filters.tourDateTo} />}

      {view === 'board' ? (
        <div className="relative flex gap-4">
          {/* Planifier n'est pas instantane : le serveur regroupe, promeut le
              chargement au depot et recalcule. Un second clic verserait deux
              fois. */}
          <BusyOverlay active={planning.isPending} label={t('planning.working')} />

          <div className="min-w-0 flex-1">
            {error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : !isPending && !isPlaceholderData ? (
              <TourBoard
                tours={data?.data ?? []}
                emptyMessage={t('tours.empty')}
                onPlanDrop={planning.drop}
                onUnplan={planning.release}
                onShowMap={setMapped}
                onEdit={setEdited}
              />
            ) : null}
          </div>

          <PlanningPoolSidebar
            requestedDate={filters.tourDate}
            customerId={customerId === ALL_CUSTOMERS ? undefined : customerId}
            isPending={planning.isPending}
            onPlan={
              soleDraft === undefined ? undefined : (payload) => planning.send(soleDraft.id, payload)
            }
          />
        </div>
      ) : (
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        rowKey={(row) => row.id}
        meta={data?.meta}
        isLoading={isPending}
        error={error}
        onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
        onPerPageChange={(perPage) => setFilters((current) => ({ ...current, perPage, page: 1 }))}
        onRetry={() => void refetch()}
        emptyMessage={t('tours.empty')}
      />
      )}

      {/* La carte d'une tournee est l'ecran de planification entier : on y vient
          pour arbitrer entre tournees, pas pour en regarder une seule. */}
      <TourMapDialog
        tour={mapped ?? linkedTour.data ?? null}
        tours={data?.data ?? []}
        date={filters.tourDate}
        onClose={() => {
          setMapped(null)
          if (linkedTourId !== null) {
            const next = new URLSearchParams(params)
            next.delete('carte')
            setParams(next, { replace: true })
          }
        }}
      />
      <TourEditDialog tour={edited} onClose={() => setEdited(null)} />
    </div>
  )
}
