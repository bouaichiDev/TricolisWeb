import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { usePermission } from '@/shared/hooks/usePermission'

import { depotFlowsApi, type InventoryReport } from '../api/depotFlows.api'

const SECTIONS = ['missing', 'misplaced', 'unexpected', 'duplicates'] as const

/**
 * Les écarts d'un inventaire, calculés au serveur, et la décision d'un responsable (`inventory.validate`) : valider ou
 * rejeter (motif exigé). Aucune décision ne corrige le stock : les écarts se traitent avec les outils existants.
 */
export function InventoryReportDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const canDecide = usePermission('inventory.validate')
  const [note, setNote] = useState('')
  const query = useQuery({ queryKey: ['package-inventory', id], queryFn: () => depotFlowsApi.inventory(id!), enabled: id !== null })
  const decide = useMutation({
    mutationFn: (decision: 'validate' | 'reject') => depotFlowsApi.decide(id!, decision, note.trim() || null),
    onSuccess: () => { toast.success(t('depotOps.inventories.decided')); onClose() },
    onError: (error: Error) => toast.error(error.message),
    onSettled: () => client.invalidateQueries({ queryKey: ['package-inventories'] }),
  })
  const session = query.data
  const line = (row: InventoryReport['missing'][number]) => [row.barcode ?? row.code, row.expectedLocation && t('depotOps.inventories.expectedAt', { code: row.expectedLocation }),
    row.scannedLocation && t('depotOps.inventories.seenAt', { code: row.scannedLocation }), row.reason && t(`depotOps.inventories.reasons.${row.reason}`), row.scans && `×${row.scans}`].filter(Boolean).join(' · ')

  return (
    <Dialog open={id !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{session?.reference ?? '…'}</DialogTitle>
          <DialogDescription>{t('depotOps.inventories.noStockEffect')}</DialogDescription>
        </DialogHeader>
        {session ? (
          <div className="flex flex-col gap-4 text-sm">
            <p>{t('depotOps.inventories.summary', session.report.counts)}</p>
            {SECTIONS.map((key) => (session.report[key].length > 0 ? (
              <section key={key} aria-label={t(`depotOps.inventories.sections.${key}`)}>
                <h4 className="font-semibold">{t(`depotOps.inventories.sections.${key}`)} ({session.report[key].length})</h4>
                <ul className="list-disc pl-5">{session.report[key].slice(0, 200).map((row, index) => <li key={`${key}-${index}`}>{line(row)}</li>)}</ul>
              </section>
            ) : null))}
            {session.decisionNote ? <p className="text-muted-foreground">{session.decisionNote}</p> : null}
            {canDecide && session.status === 'submitted' ? (
              <div className="grid gap-1.5">
                <Label htmlFor="inventory-note">{t('depotOps.inventories.note')}</Label>
                <Textarea id="inventory-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
              </div>
            ) : null}
          </div>
        ) : null}
        {canDecide && session?.status === 'submitted' ? (
          <DialogFooter>
            <Button variant="outline" disabled={note.trim() === '' || decide.isPending} onClick={() => decide.mutate('reject')}>{t('depotOps.inventories.reject')}</Button>
            <Button disabled={decide.isPending} onClick={() => decide.mutate('validate')}>{t('depotOps.inventories.validate')}</Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
