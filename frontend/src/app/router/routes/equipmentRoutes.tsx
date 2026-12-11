import { Route } from 'react-router-dom'

import { guarded } from './guarded'
import { HandlingEquipmentCreatePage } from '@/modules/handlingEquipment/pages/HandlingEquipmentCreatePage'
import { HandlingEquipmentDetailPage } from '@/modules/handlingEquipment/pages/HandlingEquipmentDetailPage'
import { HandlingEquipmentEditPage } from '@/modules/handlingEquipment/pages/HandlingEquipmentEditPage'
import { HandlingEquipmentListPage } from '@/modules/handlingEquipment/pages/HandlingEquipmentListPage'
import { MeasurementUnitCreatePage } from '@/modules/measurementUnits/pages/MeasurementUnitCreatePage'
import { MeasurementUnitEditPage } from '@/modules/measurementUnits/pages/MeasurementUnitEditPage'
import { MeasurementUnitListPage } from '@/modules/measurementUnits/pages/MeasurementUnitListPage'
import { QualificationCreatePage } from '@/modules/qualifications/pages/QualificationCreatePage'
import { QualificationEditPage } from '@/modules/qualifications/pages/QualificationEditPage'
import { QualificationListPage } from '@/modules/qualifications/pages/QualificationListPage'

/**
 * Engins de manutention, aptitudes et unités de mesure.
 *
 * À part de `fleetRoutes` pour la même raison que lui : ces référentiels
 * appartiennent aux organismes, d'où `organizationOnly` sur chaque route.
 */
export const equipmentRoutes = [
  <Route
    key="handling-equipment"
    path="/handling-equipment"
    element={guarded('handling_equipment.view', <HandlingEquipmentListPage />, { organizationOnly: true })}
  />,

  <Route
    key="handling-equipment-create"
    path="/handling-equipment/create"
    element={guarded('handling_equipment.create', <HandlingEquipmentCreatePage />, { organizationOnly: true })}
  />,

  <Route
    key="handling-equipment-detail"
    path="/handling-equipment/:id"
    element={guarded('handling_equipment.view', <HandlingEquipmentDetailPage />, { organizationOnly: true })}
  />,

  <Route
    key="handling-equipment-edit"
    path="/handling-equipment/:id/edit"
    element={guarded('handling_equipment.update', <HandlingEquipmentEditPage />, { organizationOnly: true })}
  />,

  <Route
    key="qualifications"
    path="/qualifications"
    element={guarded('qualifications.manage', <QualificationListPage />, { organizationOnly: true })}
  />,

  <Route
    key="qualification-create"
    path="/qualifications/create"
    element={guarded('qualifications.manage', <QualificationCreatePage />, { organizationOnly: true })}
  />,

  <Route
    key="qualification-edit"
    path="/qualifications/:id/edit"
    element={guarded('qualifications.manage', <QualificationEditPage />, { organizationOnly: true })}
  />,

  <Route
    key="measurement-units"
    path="/measurement-units"
    element={guarded('measurement_units.manage', <MeasurementUnitListPage />, { organizationOnly: true })}
  />,

  <Route
    key="measurement-unit-create"
    path="/measurement-units/create"
    element={guarded('measurement_units.manage', <MeasurementUnitCreatePage />, { organizationOnly: true })}
  />,

  <Route
    key="measurement-unit-edit"
    path="/measurement-units/:id/edit"
    element={guarded('measurement_units.manage', <MeasurementUnitEditPage />, { organizationOnly: true })}
  />,
]
