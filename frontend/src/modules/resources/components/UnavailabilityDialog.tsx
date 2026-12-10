import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTypeItemOptions } from '@/modules/types/hooks/useTypes'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { fromOrganizationInput, toOrganizationInput } from '@/shared/utils/timeZone'

import { useSaveUnavailability } from '../hooks/useAvailability'
import type { AffectedTour, Unavailability } from '../types/availability'
import type { ResourceType } from '../types/resource'
import { apiMessage } from '../utils/apiMessage'
import { AffectedToursNotice } from './AffectedToursNotice'

interface UnavailabilityDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  resourceType: ResourceType
  resourceId: string
  /** L'indisponibilité à modifier ; `null` pour en déclarer une. */
  editing: Unavailability | null
}

function Body({ onOpenChange, resourceType, resourceId, editing }: Omit<UnavailabilityDialogProps, 'open'>) {
  const { t } = useTranslation()
  const id = useId()

  const reasons = useTypeItemOptions('unavailability_reason')
  const save = useSaveUnavailability(resourceType, resourceId)

  const [reasonId, setReasonId] = useState(editing?.reasonId ?? '')
  // Saisies à l'heure de l'organisation, comme le reste des écrans ; l'API reçoit de l'UTC.
  const [startsAt, setStartsAt] = useState(toOrganizationInput(editing?.startsAt))
  const [endsAt, setEndsAt] = useState(toOrganizationInput(editing?.endsAt))
  const [comment, setComment] = useState(editing?.comment ?? '')
  const [error, setError] = useState<string | null>(null)
  // Posé après l'enregistrement : l'écran montre alors les tournées touchées.
  const [affected, setAffected] = useState<AffectedTour[] | null>(null)

  const submit = () => {
    setError(null)
    save.mutate(
      {
        unavailabilityId: editing?.id,
        startsAt: fromOrganizationInput(startsAt),
        endsAt: fromOrganizationInput(endsAt),
        reasonId,
        comment: comment === '' ? null : comment,
      },
      {
        onSuccess: (outcome) => setAffected(outcome.meta.affectedTours ?? []),
        onError: (failure) => setError(apiMessage(failure, t('errors.unexpected'))),
      },
    )
  }

  if (affected !== null) {
    return (
      <>
        <AffectedToursNotice tours={affected} />
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </>
    )
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <AsyncSelect
          label={t('resources.availability.unavailability.reason')}
          value={reasonId}
          onChange={setReasonId}
          options={reasons.options}
          isLoading={reasons.isLoading}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-from`}>{t('resources.availability.unavailability.from')}</Label>
            <Input id={`${id}-from`} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-to`}>{t('resources.availability.unavailability.to')}</Label>
            <Input id={`${id}-to`} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-comment`}>{t('resources.availability.unavailability.comment')}</Label>
          <Textarea id={`${id}-comment`} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          {t('common.cancel')}
        </Button>
        <Button type="button" disabled={reasonId === '' || startsAt === '' || endsAt === '' || save.isPending} onClick={submit}>
          {editing === null ? t('resources.availability.unavailability.submit') : t('common.save')}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Déclare ou modifie une indisponibilité, puis liste les tournées qu'elle touche. */
export function UnavailabilityDialog({ open, onOpenChange, ...rest }: UnavailabilityDialogProps) {
  const { t } = useTranslation()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {rest.editing === null ? t('resources.availability.unavailability.declare') : t('resources.availability.unavailability.edit')}
          </DialogTitle>
          <DialogDescription>{t('resources.availability.unavailability.hint')}</DialogDescription>
        </DialogHeader>
        <Body onOpenChange={onOpenChange} {...rest} />
      </DialogContent>
    </Dialog>
  )
}
