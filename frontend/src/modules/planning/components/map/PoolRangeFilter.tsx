import { Slider } from 'radix-ui'

export type PoolRange = [number, number]

export function PoolRangeFilter({ label, unit, max, step, value, onChange }: {
  label: string
  unit: string
  max: number
  step: number
  value: PoolRange | null
  onChange: (value: PoolRange | null) => void
}) {
  const ceiling = Math.max(max, value?.[1] ?? 0)
  const [lower, upper] = value ?? [0, ceiling]
  const format = (number: number) => number.toLocaleString('fr-CH', { maximumFractionDigits: 2 })
  const ticks = [0, 1, 2, 3, 4].map((index) => ceiling * index / 4)
  const labelsOverlap = (upper - lower) / ceiling < 0.4

  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="font-medium">{label} ({unit})</legend>
      <div className="relative h-5 text-[11px] font-semibold tabular-nums" aria-hidden>
        {[lower, upper].map((amount, index) => {
          const position = labelsOverlap ? index * 100 : amount / ceiling * 100
          return <span key={index} className="absolute whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-primary"
            style={{ left: `${position}%`, transform: `translateX(-${position}%)` }}>
            {format(amount)} {unit}
          </span>
        })}
      </div>
      <Slider.Root
        className="relative flex h-6 w-full touch-none items-center"
        min={0}
        max={ceiling}
        step={step}
        value={[lower, upper]}
        onValueChange={([min, max]) => onChange(min === 0 && max === ceiling ? null : [min, max])}
      >
        <Slider.Track className="relative h-1.5 grow rounded-full bg-muted">
          <Slider.Range className="absolute h-full rounded-full bg-primary" />
        </Slider.Track>
        {([['minimum', lower], ['maximum', upper]] as const).map(([bound, amount]) => (
          <Slider.Thumb key={bound} aria-label={`${label} ${bound}`} aria-valuetext={`${format(amount)} ${unit}`}
            className="block size-4 rounded-full border border-primary bg-background shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
        ))}
      </Slider.Root>
      <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground" aria-hidden>
        {ticks.map((tick) => <span key={tick} className="flex flex-col items-center">
          <span className="h-1 border-l border-current opacity-50" />
          {format(tick)}
        </span>)}
      </div>
    </fieldset>
  )
}
