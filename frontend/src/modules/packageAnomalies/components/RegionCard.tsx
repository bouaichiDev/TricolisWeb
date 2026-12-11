import { useId, type ReactNode } from 'react'

/**
 * Un bloc de la fiche, nommé pour les lecteurs d'écran : les trois vues du stock ne doivent pas
 * se confondre, ni à l'œil ni à l'oreille. `SectionCard` n'expose pas de région nommée.
 */
export function RegionCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  const id = useId()

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div>
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}
