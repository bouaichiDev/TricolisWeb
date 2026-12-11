import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useQualificationList } from '@/modules/qualifications/hooks/useQualifications'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { SectionCard } from '@/shared/components/layout/SectionCard'
import { Button } from '@/shared/components/ui/button'
import { usePermission } from '@/shared/hooks/usePermission'
import { apiMessage } from '@/modules/resources/utils/apiMessage'

import { useSaveServiceRequirements } from '../hooks/useServiceRequirements'
import type { Service } from '../types/service'
import { ServiceRequirementRow, type RequirementDraft } from './ServiceRequirementRow'

const toDrafts = (service: Service): RequirementDraft[] =>
  (service.requirements ?? []).map((requirement) => ({
    qualificationId: requirement.qualificationId,
    name: requirement.name ?? requirement.code ?? requirement.qualificationId,
    minLevel: requirement.minLevel?.toString() ?? '',
    minValue: requirement.minValue === null ? '' : String(Number(requirement.minValue)),
  }))

/**
 * Exigences d'un service : les aptitudes que la tournée doit réunir (hayon,
 * permis, habilitation…) pour le rendre.
 *
 * L'ensemble s'envoie d'un bloc, comme le serveur le remplace. Sans
 * `services.update`, la liste se lit sans se modifier.
 */
export function ServiceRequirementsEditor({ service }: { service: Service }) {
  const { t } = useTranslation()
  const canEdit = usePermission('services.update')

  const [drafts, setDrafts] = useState<RequirementDraft[]>(() => toDrafts(service))
  const [picked, setPicked] = useState('')
  const [error, setError] = useState<string | null>(null)

  const qualifications = useQualificationList({ page: 1, perPage: 100, sort: 'name', direction: 'asc' }, canEdit)
  const save = useSaveServiceRequirements(service.id)

  const catalogue = qualifications.data?.data ?? []
  const chosen = drafts.map((draft) => draft.qualificationId)
  const offered = catalogue
    .filter((qualification) => !chosen.includes(qualification.id))
    .map((qualification) => ({
      value: qualification.id,
      label: qualification.name,
      hint: t(`qualifications.targets.${qualification.target}`),
    }))

  const add = () => {
    const qualification = catalogue.find((candidate) => candidate.id === picked)
    if (qualification === undefined) return

    setDrafts([...drafts, { qualificationId: qualification.id, name: qualification.name, minLevel: '', minValue: '' }])
    setPicked('')
  }

  const submit = () => {
    setError(null)
    save.mutate(
      drafts.map((draft) => ({
        qualificationId: draft.qualificationId,
        minLevel: draft.minLevel === '' ? null : Number(draft.minLevel),
        minValue: draft.minValue === '' ? null : Number(draft.minValue),
      })),
      { onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))) },
    )
  }

  return (
    <SectionCard title={t('services.requirements.title')} description={t('services.requirements.hint')}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2">
          {drafts.length === 0 ? (
            <li className="text-sm text-muted-foreground">{t('services.requirements.empty')}</li>
          ) : null}

          {canEdit
            ? drafts.map((draft, index) => (
                <ServiceRequirementRow
                  key={draft.qualificationId}
                  draft={draft}
                  qualification={catalogue.find((qualification) => qualification.id === draft.qualificationId)}
                  onChange={(next) => setDrafts(drafts.map((item, position) => (position === index ? next : item)))}
                  onRemove={() => setDrafts(drafts.filter((_, position) => position !== index))}
                />
              ))
            : drafts.map((draft) => (
                <li key={draft.qualificationId} className="rounded-lg border p-2 text-sm">
                  <span className="font-medium">{draft.name}</span>
                  {draft.minLevel !== '' ? ` · ${t('services.requirements.levelFrom', { level: draft.minLevel })}` : ''}
                  {draft.minValue !== '' ? ` · ${t('services.requirements.valueFrom', { value: draft.minValue })}` : ''}
                </li>
              ))}
        </ul>

        {canEdit ? (
          <>
            <div className="flex items-end gap-2">
              <div className="min-w-64">
                <AsyncSelect
                  label={t('services.requirements.qualification')}
                  value={picked}
                  onChange={setPicked}
                  options={offered}
                  isLoading={qualifications.isLoading}
                />
              </div>
              <Button type="button" variant="outline" disabled={picked === ''} onClick={add}>
                {t('services.requirements.add')}
              </Button>
            </div>

            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end">
              <Button type="button" disabled={save.isPending} onClick={submit}>
                {save.isPending ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </SectionCard>
  )
}
