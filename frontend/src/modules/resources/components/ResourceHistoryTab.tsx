import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { formatDateTime } from '@/shared/utils/format'
import { organizationDay } from '@/shared/utils/timeZone'

import { useResourceHistory } from '../hooks/useResourceHistory'
import type { ResourceType } from '../types/resource'
import { ResourceHistoryDetails } from './ResourceHistoryDetails'

interface ResourceHistoryTabProps {
  resourceType: ResourceType
  resourceId: string
}

/**
 * La ressource telle qu’elle était (ou sera) à une date : changer la date relit la vue.
 *
 * Sans historique (`versioned` faux), les caractéristiques sont les valeurs
 * actuelles ; avant la première version connue, ce sont celles de la première.
 * Les coûts n’apparaissent que si le serveur les renvoie.
 */
export function ResourceHistoryTab({ resourceType, resourceId }: ResourceHistoryTabProps) {
  const { t } = useTranslation()
  const id = useId()
  const [day, setDay] = useState(() => organizationDay())
  const history = useResourceHistory(resourceType, resourceId, day)
  const view = history.data

  return (
    <SectionCard title={t('resources.history.title')} description={t('resources.history.hint')}>
      <div className="flex flex-col gap-4">
        <div className="flex max-w-xs flex-col gap-2">
          <Label htmlFor={id}>{t('resources.history.date')}</Label>
          <Input id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </div>

        {history.isError ? <p role="alert" className="text-sm text-destructive">{t('errors.unexpected')}</p> : null}

        {view?.beforeFirstVersion ? (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
            {t('resources.history.beforeFirst', { date: formatDateTime(view.versions[0]?.validFrom) })}
          </p>
        ) : null}
        {view && !view.versioned ? (
          <p className="text-sm text-muted-foreground">{t('resources.history.unversioned')}</p>
        ) : null}

        {view ? <ResourceHistoryDetails view={view} /> : null}

        {view && view.versions.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('resources.history.versions')}</h3>
            <ul className="flex flex-col gap-1 text-sm">
              {view.versions.map((version) => (
                <li key={version.validFrom}>{formatDateTime(version.validFrom)}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </SectionCard>
  )
}
