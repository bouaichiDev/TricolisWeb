import { useState } from 'react'

import { MAX_PHOTOS, type Photo, withPhoto } from '@/depot/entryMode'
import { type DamageCause, damageProblem } from '@/depot/receptions/damage'
import { type RefusalCause, refusalProblem } from '@/depot/receptions/refusalReasons'
import type { Condition, Finding, PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, PhotoPicker, Segmented, TextField } from '@/ui'

import { DamageCausePicker } from './DamageCausePicker'
import { PhotoCapture } from './PhotoCapture'
import { RefusalFields } from './RefusalFields'

interface CheckPackageSheetProps {
  pkg: PackageView | null
  /** L'état proposé à l'ouverture : « Signaler un problème » part d'un colis abîmé. */
  seed?: Condition
  /** Causes de dommage servies par l'API : une est obligatoire pour un colis endommagé. */
  causes?: DamageCause[]
  /** Droit `receptions.refuse` : propose « Refusé » (motif écrit obligatoire, motif codé s'il y en a). */
  canRefuse?: boolean
  refusalCauses?: RefusalCause[]
  onSave: (found: Finding, photos: Photo[]) => Promise<void>
  onClose: () => void
}

/**
 * La fiche de constat d'un colis : présence, état, cause d'un dommage (une anomalie s'ouvrira),
 * commentaire (obligatoire si la cause l'exige), jusqu'à cinq photos (sans doublon).
 */
export function CheckPackageSheet({ pkg, seed = 'intact', causes = [], canRefuse = false, refusalCauses = [], onSave, onClose }: CheckPackageSheetProps) {
  const [presence, setPresence] = useState<Finding['presence']>('received')
  const [condition, setCondition] = useState<Condition>(seed)
  const [comment, setComment] = useState('')
  const [cause, setCause] = useState<string | null>(null)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const damaged = presence === 'received' && condition === 'damaged'
  const refused = presence === 'received' && condition === 'refused'
  const commentRequired = refused || (damaged && causes.some((entry) => entry.code === cause && entry.requiresComment))

  function reset() {
    setPresence('received')
    setCondition('intact')
    setComment('')
    setCause(null)
    setPhotos([])
    setError(null)
  }

  function changeComment(value: string) {
    setComment(value)
    if (commentRequired && value.trim() !== '') setError(null)
  }

  async function save() {
    const found: Finding = { presence, condition: presence === 'missing' ? 'unknown' : condition, comment: comment.trim() === '' ? null : comment.trim(), causeCode: damaged || refused ? cause : null }
    const problem = damageProblem(found, causes) ?? refusalProblem(found, refusalCauses)
    if (problem !== null) return setError(problem)
    setBusy(true)
    try {
      await onSave(found, photos)
      reset()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const close = () => { reset(); onClose() }

  return (
    <FormSheet
      visible={pkg !== null}
      title={fr.receptions.check.title(pkg?.barcode ?? '')}
      subtitle={pkg?.description ?? null}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(taken) => setPhotos((current) => withPhoto(current, taken))} onClose={() => setCamera(false)} />}
    >
      <Segmented
        options={[
          { value: 'received', label: fr.receptions.presence.received, icon: 'packageCheck', testID: 'presence-received' },
          { value: 'missing', label: fr.receptions.presence.missing, icon: 'packageX', testID: 'presence-missing' },
        ]}
        value={presence}
        onChange={setPresence}
      />
      {presence === 'received' ? (
        <Segmented
          options={[
            { value: 'intact', label: fr.receptions.condition.intact, ...(canRefuse ? {} : { icon: 'check' as const }), testID: 'condition-intact' },
            { value: 'damaged', label: fr.receptions.condition.damaged, ...(canRefuse ? {} : { icon: 'alert' as const }), testID: 'condition-damaged' },
            ...(canRefuse ? [{ value: 'refused' as const, label: fr.depotRefusal.refused, testID: 'condition-refused' }] : []),
          ]}
          value={condition}
          onChange={(next) => { setCondition(next); setCause(null) }}
        />
      ) : null}
      {damaged ? <DamageCausePicker causes={causes} value={cause} onChange={(code) => { setCause(code); setError(null) }} /> : null}
      {refused ? <RefusalFields causes={refusalCauses} value={cause} onChange={(code) => { setCause(code); setError(null) }} /> : null}
      <TextField
        label={refused ? fr.depotRefusal.reason : commentRequired ? fr.receptions.check.requiredCommentLabel : fr.receptions.check.comment}
        value={comment}
        onChangeText={changeComment}
        multiline
        maxLength={500}
        testID="check-comment"
      />
      <PhotoPicker
        label={fr.depotReception.photos.title}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="check-photo"
      />
      {error ? <Banner tone="danger" message={error} testID="check-error" /> : null}
      <ActionRow>
        <Button label={fr.receptions.check.cancel} variant="secondary" onPress={close} />
        <Button label={fr.receptions.check.save} icon="check" busy={busy} onPress={save} testID="check-save" />
      </ActionRow>
    </FormSheet>
  )
}
