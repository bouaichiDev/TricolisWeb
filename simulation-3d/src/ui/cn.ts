import { clsx } from 'clsx'

export function cn(...v: Parameters<typeof clsx>) {
  return clsx(...v)
}
