import { useTranslation } from 'react-i18next'

import { RegionCard } from '@/modules/packageAnomalies/components/RegionCard'
import { Button } from '@/shared/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui/table'
import { formatDateTime, formatMoney } from '@/shared/utils/format'

import type { CollectionDeclaration, CollectionSettings } from '../types/collection'
import { DeclarationStatusBadge, DuplicateBadge } from './CollectionBadges'
import { DeclarationEvidence } from './DeclarationEvidence'

export type ReviewAction = 'validate' | 'reject'

interface DeclarationsTableProps {
  declarations: CollectionDeclaration[]
  settings?: CollectionSettings
  canReview: boolean
  onReview: (declaration: CollectionDeclaration, action: ReviewAction) => void
}

const HEADERS = ['amount', 'method', 'reference', 'declaredAtDevice', 'declaredAt', 'driver', 'status', 'review', 'evidence'] as const

/** Qui a traité la déclaration, quand, et pourquoi en cas de refus. */
function Review({ declaration }: { declaration: CollectionDeclaration }) {
  const { t } = useTranslation()

  if (declaration.status === 'validated') {
    return <span>{t('collections.review.validatedBy', { name: declaration.validatedByName ?? '—', at: formatDateTime(declaration.validatedAt) })}</span>
  }
  if (declaration.status === 'rejected') {
    return (
      <span className="flex flex-col">
        <span>{t('collections.review.rejectedBy', { name: declaration.rejectedByName ?? '—', at: formatDateTime(declaration.rejectedAt) })}</span>
        {declaration.rejectionReason ? <span className="text-xs text-muted-foreground">{declaration.rejectionReason}</span> : null}
      </span>
    )
  }

  return <span className="text-muted-foreground">—</span>
}

/**
 * Les déclarations du chauffeur. L'heure de l'appareil et celle du serveur sont montrées côte à
 * côte : un écart trahit une saisie hors ligne. Valider et refuser n'existent que sur une
 * déclaration encore `declared`, et avec `collections.validate`.
 */
export function DeclarationsTable({ declarations, settings, canReview, onReview }: DeclarationsTableProps) {
  const { t } = useTranslation()
  const method = (declaration: CollectionDeclaration) =>
    declaration.methodLabel ?? settings?.methods.find((item) => item.code === declaration.method)?.label ?? declaration.method

  return (
    <RegionCard title={t('collections.sections.declarations')}>
      {declarations.length === 0 ? <p className="text-sm text-muted-foreground">{t('collections.declarations.empty')}</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              {HEADERS.map((key) => <TableHead key={key}>{t(`collections.declarations.${key}`)}</TableHead>)}
              {canReview ? <TableHead className="text-right">{t('common.actions')}</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {declarations.map((declaration) => (
              <TableRow key={declaration.id}>
                <TableCell className="tabular-nums">{formatMoney(declaration.amount, declaration.currencyCode)}</TableCell>
                <TableCell>{method(declaration)}</TableCell>
                <TableCell>{declaration.reference ?? '—'}</TableCell>
                <TableCell>{formatDateTime(declaration.declaredAtDevice) || '—'}</TableCell>
                <TableCell>{formatDateTime(declaration.declaredAt) || '—'}</TableCell>
                <TableCell>{declaration.driverName ?? declaration.declaredByName ?? '—'}</TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    <DeclarationStatusBadge status={declaration.status} settings={settings} />
                    {declaration.possibleDuplicate ? <DuplicateBadge /> : null}
                  </span>
                </TableCell>
                <TableCell><Review declaration={declaration} /></TableCell>
                <TableCell><DeclarationEvidence documents={declaration.documents} /></TableCell>
                {canReview ? (
                  <TableCell className="whitespace-nowrap text-right">
                    {declaration.status === 'declared' ? (
                      <span className="inline-flex gap-2">
                        <Button size="sm" onClick={() => onReview(declaration, 'validate')}>{t('collections.actions.validate')}</Button>
                        <Button size="sm" variant="outline" onClick={() => onReview(declaration, 'reject')}>{t('collections.actions.reject')}</Button>
                      </span>
                    ) : null}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </RegionCard>
  )
}
