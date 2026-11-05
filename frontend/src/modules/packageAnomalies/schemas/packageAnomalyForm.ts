import { z } from 'zod'

const reason = z.string().trim().min(1, 'packageAnomalies.form.reasonRequired').max(2000, 'validation.max')

export const openAnomalySchema = z.object({
  packageId: z.string().min(1, 'packageAnomalies.form.packageRequired'),
  type: z.string().min(1, 'validation.required'),
  reason,
})
export type OpenAnomalyValues = z.infer<typeof openAnomalySchema>

export const noteSchema = z.object({ note: z.string().trim().min(1, 'packageAnomalies.form.noteRequired').max(2000, 'validation.max') })
export type NoteValues = z.infer<typeof noteSchema>

export const foundSchema = z.object({ reason, stockLocationId: z.string(), condition: z.string() })
export type FoundValues = z.infer<typeof foundSchema>

export const regularizeSchema = z.object({ reason })
export type RegularizeValues = z.infer<typeof regularizeSchema>

export const reintegrateSchema = z.object({ reason, stockLocationId: z.string().min(1, 'packageAnomalies.form.locationRequired') })
export type ReintegrateValues = z.infer<typeof reintegrateSchema>
