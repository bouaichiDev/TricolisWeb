import { File as FileIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { formatBytes } from '@/shared/utils/format'

import { collectionsApi } from '../api/collections.api'
import { useEvidenceFile } from '../hooks/useEvidenceFile'
import type { CollectionDocument } from '../types/collection'

const isImage = (document: CollectionDocument) => document.mimeType.startsWith('image/')

/** Une photo : vignette chargée avec l'authentification, agrandie dans un dialogue. */
function ImageEvidence({ document }: { document: CollectionDocument }) {
  const { t } = useTranslation()
  const file = useEvidenceFile(document.url, true)
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('collections.evidence.open', { name: document.fileName })} className="size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
        {file.url ? <img src={file.url} alt={document.fileName} loading="lazy" className="size-full object-cover" /> : null}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{document.fileName}</DialogTitle>
            <DialogDescription>{formatBytes(document.size)}</DialogDescription>
          </DialogHeader>
          {file.url ? <img src={file.url} alt={document.fileName} className="max-h-[70vh] w-full object-contain" /> : null}
          {file.url ? <a href={file.url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">{t('collections.evidence.newTab')}</a> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Un autre fichier : récupéré au clic par le client, puis ouvert dans un nouvel onglet. */
function FileEvidence({ document }: { document: CollectionDocument }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  const open = async () => {
    setBusy(true)
    try {
      const url = URL.createObjectURL(await collectionsApi.document(document.url))
      window.open(url, '_blank', 'noopener')
      // Laissé le temps à l'onglet de lire le fichier avant de le libérer.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      toast.error(t('collections.evidence.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" variant="link" size="sm" className="h-auto p-0" disabled={busy} onClick={() => void open()}>
      <FileIcon className="size-4" aria-hidden />
      {document.fileName}
    </Button>
  )
}

export function DeclarationEvidence({ documents }: { documents: CollectionDocument[] }) {
  const { t } = useTranslation()

  if (documents.length === 0) return <span className="text-muted-foreground">{t('collections.evidence.none')}</span>

  return (
    <div className="flex flex-wrap items-center gap-2">
      {documents.map((document) => isImage(document)
        ? <ImageEvidence key={document.id} document={document} />
        : <FileEvidence key={document.id} document={document} />)}
    </div>
  )
}
