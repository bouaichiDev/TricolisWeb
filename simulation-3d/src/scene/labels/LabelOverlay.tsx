/**
 * Hors du canevas : la couche DOM des étiquettes. Les éléments sont cachés
 * à leur création ; le projecteur les place et les affiche.
 */
import { useLayoutEffect } from 'react'
import type { LabelRegistry, LabelSpec } from './registry'

export function LabelOverlay({ registry, specs }: { registry: LabelRegistry; specs: LabelSpec[] }) {
  useLayoutEffect(() => registry.setSpecs(specs), [registry, specs])
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden data-testid="label-overlay">
      {specs.map((s) => (
        <div
          key={s.key}
          ref={(el) => registry.bind(s.key, el)}
          className={`absolute left-0 top-0 ${s.className}`}
          style={{ display: 'none', borderColor: s.color, willChange: 'transform' }}
          data-label={s.target}
        >
          {s.kind === 'package' && s.color && <span className="sim-tag__dot" style={{ background: s.color }} />}
          {s.text}
        </div>
      ))}
    </div>
  )
}
