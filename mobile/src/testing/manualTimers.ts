/** Un déclencheur dont les minuteries ne partent que quand le test le décide. */
export function manualTimers() {
  const pending: { work: () => void; ms: number; cancelled: boolean }[] = []
  return {
    pending,
    live: () => pending.filter((timer) => !timer.cancelled),
    schedule: (work: () => void, ms: number) => {
      const timer = { work, ms, cancelled: false }
      pending.push(timer)
      return () => { timer.cancelled = true }
    },
    fire: (ms: number) => {
      const timer = pending.find((entry) => !entry.cancelled && entry.ms === ms)
      if (!timer) throw new Error(`aucune minuterie de ${ms} ms`)
      timer.cancelled = true
      timer.work()
    },
  }
}
