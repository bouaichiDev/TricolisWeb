import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { usePermission } from '@/shared/hooks/usePermission'

import { barcodesApi } from '../api/barcodes.api'

/**
 * Les codes-barres d'un colis : la référence Tricolis, puis les codes externes associés (au dépôt ou ici), actifs ou
 * retirés, avec leur motif. Associer et retirer demandent `package_barcodes.manage` ; un retrait est motivé.
 */
export function PackageBarcodesPanel({ packageId, barcode }: { packageId: string; barcode: string | null }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const canManage = usePermission('package_barcodes.manage')
  const key = ['package-barcodes', packageId]
  const list = useQuery({ queryKey: key, queryFn: () => barcodesApi.list(packageId) })
  const refresh = () => client.invalidateQueries({ queryKey: key })
  const add = useMutation({ mutationFn: (code: string) => barcodesApi.add(packageId, { code }), onError: (error: Error) => toast.error(error.message), onSettled: refresh })
  const remove = useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => barcodesApi.deactivate(packageId, id, reason), onError: (error: Error) => toast.error(error.message), onSettled: refresh })
  const [code, setCode] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  return (
    <section className="flex flex-col gap-3" aria-label={t('packages.barcodes.title')}>
      <h3 className="text-sm font-semibold">{t('packages.barcodes.title')}</h3>
      <p className="text-sm text-muted-foreground">{t('packages.barcodes.primary', { code: barcode ?? '—' })}</p>
      {(list.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t('packages.barcodes.empty')}</p> : (
        <ul className="divide-y text-sm">
          {(list.data ?? []).map((alias) => (
            <li key={alias.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <span className="font-mono">{alias.code}</span>
                <span className="text-muted-foreground"> · {t(`packages.barcodes.status.${alias.status}`)}{alias.reason ? ` · ${alias.reason}` : ''}</span>
              </span>
              {canManage && alias.status === 'active' ? (
                removing === alias.id ? (
                  <span className="flex gap-2">
                    <Input className="h-8 w-48" aria-label={t('packages.barcodes.reason')} placeholder={t('packages.barcodes.reason')} value={reason} onChange={(event) => setReason(event.target.value)} />
                    <Button size="sm" disabled={reason.trim().length < 3 || remove.isPending} onClick={() => remove.mutate({ id: alias.id, reason }, { onSuccess: () => { setRemoving(null); setReason('') } })}>{t('packages.barcodes.confirmRemove')}</Button>
                  </span>
                ) : <Button size="sm" variant="ghost" onClick={() => setRemoving(alias.id)}>{t('packages.barcodes.remove')}</Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="flex gap-2">
          <Input className="w-64" aria-label={t('packages.barcodes.code')} placeholder={t('packages.barcodes.code')} value={code} maxLength={128} onChange={(event) => setCode(event.target.value)} />
          <Button disabled={code.trim() === '' || add.isPending} onClick={() => add.mutate(code.trim(), { onSuccess: () => setCode('') })}>{t('packages.barcodes.add')}</Button>
        </div>
      ) : null}
    </section>
  )
}
