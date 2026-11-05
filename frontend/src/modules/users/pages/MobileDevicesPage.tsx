import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SearchInput } from '@/shared/components/data/SearchInput'
import { PageHeader } from '@/shared/components/layout/PageHeader'

import { MobileDevicesTable } from '../components/MobileDevicesTable'

/** Les appareils de l'application mobile de toute l'organisation : retrouver un téléphone perdu sans connaître son porteur. */
export function MobileDevicesPage() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('users.devices.title')} description={t('users.devices.subtitle')} />
      <SearchInput value={search} onChange={setSearch} />
      <MobileDevicesTable search={search} />
    </div>
  )
}
