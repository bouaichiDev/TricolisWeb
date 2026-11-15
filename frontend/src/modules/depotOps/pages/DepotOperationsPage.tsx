import { useTranslation } from 'react-i18next'

import { PageHeader } from '@/shared/components/layout/PageHeader'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'

import { ProvisionalPackagesTab } from '../components/ProvisionalPackagesTab'

/**
 * Opérations dépôt au back-office : ce que le terrain enregistre et qu'un responsable suit ou valide. Une seule page,
 * un onglet par flux ; chacun lit les tables déjà tenues par le mobile, aucune gestion de stock parallèle.
 */
export function DepotOperationsPage() {
  const { t } = useTranslation()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('depotOps.title')} description={t('depotOps.description')} />
      <Tabs defaultValue="provisional">
        <TabsList>
          <TabsTrigger value="provisional">{t('depotOps.tabs.provisional')}</TabsTrigger>
        </TabsList>
        <TabsContent value="provisional"><ProvisionalPackagesTab /></TabsContent>
      </Tabs>
    </div>
  )
}
