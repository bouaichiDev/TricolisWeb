import { z } from 'zod'

/** Un refus se justifie : le chauffeur et l'audit le liront. */
export const rejectSchema = z.object({
  reason: z.string().trim().min(3, 'collections.form.reasonMin').max(500, 'collections.form.reasonMax'),
})
export type RejectValues = z.infer<typeof rejectSchema>

/** Montant saisi à la française ou non : la virgule devient un point, jamais un flottant. */
export const normalizeAmount = (value: string) => value.trim().replace(',', '.')

/** La forme du contrat, deux décimales : « 120,5 » part en « 120.50 ». */
export function toAmount(value: string): string {
  const [units, decimals = ''] = normalizeAmount(value).split('.')

  return `${units}.${decimals.padEnd(2, '0')}`
}

const optionalText = z.string().trim().max(255, 'collections.form.textMax')

export const expectedSchema = z.object({
  expectedAmount: z
    .string()
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(normalizeAmount(value)), 'collections.form.amountFormat')
    .refine((value) => Number.parseFloat(normalizeAmount(value)) > 0, 'collections.form.amountPositive'),
  beneficiary: optionalText,
  reference: optionalText,
})
export type ExpectedValues = z.infer<typeof expectedSchema>
