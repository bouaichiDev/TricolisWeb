import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'

import { useDockMutations, useDocks } from '../hooks/useDocks'

/**
 * Les quais d'un dépôt (écart 9) : l'agent en choisit un à la fin de préparation d'une tournée.
 * Un quai se désactive au lieu d'être supprimé : les préparations passées le gardent.
 */
export function DepotDocksPanel({ depotId }: { depotId: string }) {
  const { t } = useTranslation()
  const docks = useDocks(depotId)
  const { create, toggle } = useDockMutations(depotId)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const ready = code.trim() !== '' && name.trim() !== ''

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <Input className="w-32" aria-label={t('depots.docks.code')} placeholder={t('depots.docks.code')} value={code} maxLength={32} onChange={(event) => setCode(event.target.value)} />
        <Input className="w-64" aria-label={t('depots.docks.name')} placeholder={t('depots.docks.name')} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        <Button disabled={!ready || create.isPending} onClick={() => create.mutate({ code: code.trim(), name: name.trim() }, { onSuccess: () => { setCode(''); setName('') } })}>
          {t('depots.docks.add')}
        </Button>
      </div>

      {(docks.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('depots.docks.empty')}</p>
      ) : (
        <ul className="divide-y" aria-label={t('depots.docks.title')}>
          {(docks.data ?? []).map((dock) => (
            <li key={dock.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>
                <span className="font-medium">{dock.code}</span> · {dock.name}
                {dock.status === 'inactive' ? <span className="text-muted-foreground"> · {t('depots.docks.inactive')}</span> : null}
              </span>
              <Button size="sm" variant="ghost" disabled={toggle.isPending} onClick={() => toggle.mutate(dock)}>
                {dock.status === 'active' ? t('depots.docks.deactivate') : t('depots.docks.activate')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
