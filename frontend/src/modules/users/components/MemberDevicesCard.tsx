import { useTranslation } from 'react-i18next'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { SectionCard } from '@/shared/components/layout/SectionCard'

import { MobileDevicesTable } from './MobileDevicesTable'

/** Les appareils d'un membre, sur sa fiche : c'est là qu'on vient quand il appelle pour un téléphone perdu. */
export function MemberDevicesCard({ userId }: { userId: string }) {
  const { t } = useTranslation()

  return (
    <PermissionGuard permission="mobile_devices.manage">
      <SectionCard title={t('users.devices.title')} description={t('users.devices.memberHint')}>
        <MobileDevicesTable userId={userId} showUser={false} />
      </SectionCard>
    </PermissionGuard>
  )
}
