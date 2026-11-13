import { Navigate, Route, useParams } from 'react-router-dom'

import { guarded } from './guarded'
import { TourCreatePage } from '@/modules/tours/pages/TourCreatePage'
import { TourEditPage } from '@/modules/tours/pages/TourEditPage'
import { TourListPage } from '@/modules/tours/pages/TourListPage'

function OpenTourOnMap() {
  const { id } = useParams()
  return <Navigate to={id ? `/tours?carte=${encodeURIComponent(id)}` : '/tours'} replace />
}

/**
 * Transport : la planification et les tournées.
 *
 * `tours.view` gouverne les trois écrans — la planification est une façon de
 * composer une tournée, pas un domaine à part avec ses propres droits.
 */
export const transportRoutes = [
  <Route
    key="planning"
    path="/planning"
    element={guarded('tours.view', <Navigate to="/tours" replace />, { organizationOnly: true })}
  />,
  <Route
    key="tours"
    path="/tours"
    element={guarded('tours.view', <TourListPage />, { organizationOnly: true })}
  />,
  <Route
    key="tour-create"
    path="/tours/create"
    element={guarded('tours.create', <TourCreatePage />, { organizationOnly: true })}
  />,
  <Route
    key="tour-edit"
    path="/tours/:id/edit"
    element={guarded('tours.update', <TourEditPage />, { organizationOnly: true })}
  />,
  <Route
    key="tour-detail"
    path="/tours/:id"
    element={guarded('tours.view', <OpenTourOnMap />, { organizationOnly: true })}
  />,
]
