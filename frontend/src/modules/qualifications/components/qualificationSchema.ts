import { z } from 'zod'

export const NO_UNIT = 'none'

/** Contraintes reprises de `StoreQualificationRequest` ; le niveau se saisit en texte. */
export const qualificationSchema = z.object({
  code: z.string().min(1, 'validation.required').max(64, 'validation.max').regex(/^[a-z0-9_]+$/, 'measurementUnits.codeFormat'),
  name: z.string().min(1, 'validation.required').max(255, 'validation.max'),
  kind: z.enum(['skill', 'equipment']),
  target: z.enum(['person', 'transport']),
  maxLevel: z.string().regex(/^(\d{1,3})?$/, 'validation.number'),
  valueUnitId: z.string(),
  status: z.string().min(1, 'validation.required'),
})

export type QualificationFormValues = z.infer<typeof qualificationSchema>
