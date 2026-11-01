import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { SearchInput } from '@/shared/components/data/SearchInput'
import { AsyncSelect } from '@/shared/components/form/AsyncSelect'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

import { useAnomalyPackageSearch, useOpenAnomaly } from '../hooks/usePackageAnomalies'
import { openAnomalySchema, type OpenAnomalyValues } from '../schemas/packageAnomalyForm'
import type { PackageAnomalySettings } from '../types/packageAnomaly'
import { AnomalyTextArea } from './AnomalyTextArea'

interface OpenAnomalyDialogProps {
  settings?: PackageAnomalySettings
  onClose: () => void
}

/** Signaler un colis de l'organisation : le chercher, dire ce qu'il a, dire pourquoi. */
export function OpenAnomalyDialog({ settings, onClose }: OpenAnomalyDialogProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const packages = useAnomalyPackageSearch(search)
  const open = useOpenAnomaly()
  const form = useForm<OpenAnomalyValues>({ resolver: zodResolver(openAnomalySchema), defaultValues: { packageId: '', type: '', reason: '' } })
  const { formError, handleError, clearError } = useApiFormError(form)

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      const anomaly = await open.mutateAsync({ packageId: values.packageId, type: values.type, reason: values.reason.trim() })
      onClose()
      void navigate(`/package-anomalies/${anomaly.id}`)
    } catch (error) {
      handleError(error)
    }
  })

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('packageAnomalies.open')}</DialogTitle>
          <DialogDescription>{t('packageAnomalies.form.openHint')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormErrorSummary message={formError} />
          <SearchInput value={search} onChange={setSearch} label={t('packageAnomalies.form.searchPackage')} placeholder={t('packageAnomalies.filters.searchPlaceholder')} />

          <Controller
            control={form.control}
            name="packageId"
            render={({ field, fieldState }) => (
              <fieldset className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                <legend className="sr-only">{t('packageAnomalies.form.package')}</legend>
                {packages.isFetching ? <p className="text-sm text-muted-foreground">{t('common.loading')}</p> : null}
                {packages.data?.length === 0 ? <p className="text-sm text-muted-foreground">{t('packageAnomalies.form.noPackage')}</p> : null}
                {(packages.data ?? []).map((option) => (
                  <label key={option.id} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                    <input type="radio" name={field.name} value={option.id} checked={field.value === option.id} onChange={() => field.onChange(option.id)} />
                    <span className="flex flex-col">
                      <span className="font-medium">{option.barcode ?? option.reference ?? option.id}</span>
                      <span className="text-xs text-muted-foreground">{[option.orderNumber, option.customerName, option.description].filter(Boolean).join(' · ')}</span>
                      {option.hasOpenAnomaly ? <span className="text-xs text-warning">{t('packageAnomalies.form.hasOpenAnomaly')}</span> : null}
                    </span>
                  </label>
                ))}
                {fieldState.error ? <p role="alert" className="text-sm text-destructive">{t(fieldState.error.message ?? '', { defaultValue: fieldState.error.message })}</p> : null}
              </fieldset>
            )}
          />

          <Controller
            control={form.control}
            name="type"
            render={({ field, fieldState }) => (
              <AsyncSelect
                label={t('packageAnomalies.form.type')}
                value={field.value}
                onChange={field.onChange}
                options={(settings?.manualTypes ?? []).map((type) => ({ value: type.code, label: type.label }))}
                required
                error={fieldState.error ? t(fieldState.error.message ?? '', { defaultValue: fieldState.error.message }) : undefined}
              />
            )}
          />
          <AnomalyTextArea form={form} name="reason" label={t('packageAnomalies.form.reason')} />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={open.isPending}>{t('packageAnomalies.form.openSubmit')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
