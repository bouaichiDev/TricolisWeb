import { useTranslation } from 'react-i18next'

import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { usePermission } from '@/shared/hooks/usePermission'

import { InventoriesTab } from '../components/InventoriesTab'
import { PickupsTab } from '../components/PickupsTab'
import { ProvisionalPackagesTab } from '../components/ProvisionalPackagesTab'
import { TransfersTab } from '../components/TransfersTab'

/**
 * Opérations dépôt au back-office : ce que le terrain enregistre et qu'un responsable suit ou valide. Une seule page,
 * un onglet par flux (selon son droit) ; chacun lit les tables déjà tenues par le mobile, aucune gestion de stock parallèle.
 */
export function DepotOperationsPage() {
  const { t } = useTranslation()
  const canPickups = usePermission('depot_pickups.view')
  const canTransfers = usePermission('depot_transfers.view')
  const canInventories = usePermission('inventory.view')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('depotOps.title')} description={t('depotOps.description')} />
      <Tabs defaultValue="provisional">
        <TabsList>
          <TabsTrigger value="provisional">{t('depotOps.tabs.provisional')}</TabsTrigger>
          {canPickups ? <TabsTrigger value="pickups">{t('depotOps.tabs.pickups')}</TabsTrigger> : null}
          {canTransfers ? <TabsTrigger value="transfers">{t('depotOps.tabs.transfers')}</TabsTrigger> : null}
          {canInventories ? <TabsTrigger value="inventories">{t('depotOps.tabs.inventories')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="provisional"><ProvisionalPackagesTab /></TabsContent>
        {canPickups ? <TabsContent value="pickups"><PickupsTab /></TabsContent> : null}
        {canTransfers ? <TabsContent value="transfers"><TransfersTab /></TabsContent> : null}
        {canInventories ? <TabsContent value="inventories"><InventoriesTab /></TabsContent> : null}
      </Tabs>
    </div>
  )
}
