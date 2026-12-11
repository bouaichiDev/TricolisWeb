import { useQuery } from '@tanstack/react-query'
import { Download, Smartphone } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/components/ui/dialog'

interface MobileRelease {
  version: string
  releasedAt: string
  url: string
}

const apiOrigin = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '')

export function MobileAppDownloads() {
  const [open, setOpen] = useState(false)
  const releases = useQuery({
    queryKey: ['mobile-app', 'releases'],
    enabled: open,
    queryFn: async ({ signal }): Promise<MobileRelease[]> => {
      const response = await fetch(`${apiOrigin}/api/v1/mobile-app/releases`, {
        signal,
        headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error('Impossible de charger les versions Android.')
      const { data } = await response.json() as { data: MobileRelease[] }
      return data
    },
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Application mobile" title="Application mobile">
          <Smartphone className="size-5" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Application mobile Tricolis</DialogTitle>
          <DialogDescription>Télécharger l’application Android (APK).</DialogDescription>
        </DialogHeader>
        {releases.isPending && <p role="status">Chargement des versions…</p>}
        {releases.isError && (
          <div role="alert" className="space-y-2">
            <p>Impossible de charger les versions Android.</p>
            <Button variant="outline" onClick={() => void releases.refetch()}>Réessayer</Button>
          </div>
        )}
        {releases.data?.length === 0 && <p>Aucune version Android disponible.</p>}
        {releases.data && releases.data.length > 0 && (
          <ul className="divide-y">
            {releases.data.map((release) => (
              <li key={release.version} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">Version {release.version}</p>
                  <time className="text-muted-foreground text-sm" dateTime={release.releasedAt}>{new Date(`${release.releasedAt}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}</time>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={release.url} aria-label={`Télécharger la version ${release.version}`}><Download aria-hidden /> Télécharger</a>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
