import { router } from 'expo-router'
import { useCallback, useRef, useState } from 'react'

import { useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, EmptyState, ListScreen, LoadingSkeleton } from '@/ui'

import { IssueCard, type IssueActions } from './IssueCard'
import { ProofPreview } from './ProofPreview'

/**
 * Tout ce qui attend une décision de l'agent : conflits et refus, sans plafond, avec
 * le colis et la tournée en clair, la valeur du serveur et la sienne. Rien ne se
 * tranche tout seul, et une preuve refusée reste lisible ici.
 */
export function IssuesScreen() {
  const { issues } = useServices()
  const { runner } = useSync()
  const referentials = useReferentials()
  const read = useCallback(() => issues.list(), [issues])
  const { data, loading, reload } = useDeviceQuery(read, [])
  const [failed, setFailed] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)

  const acting = useRef(false)

  async function act(work: () => Promise<unknown>, send = false) {
    // Un double appui sur « Renvoyer » : un seul geste.
    if (acting.current) return
    acting.current = true
    setFailed(false)
    try {
      await work()
      await reload()
      await runner.refresh()
      // Un geste de l'agent : ni délai de reprise ni attente, le passage part maintenant.
      if (send) void runner.sync()
    } catch {
      setFailed(true)
    } finally {
      acting.current = false
    }
  }

  const actions: IssueActions = {
    keepServer: (id) => { void act(() => issues.dismiss(id)) },
    resend: (id) => { void act(() => issues.resend(id), true) },
    later: (id) => { void act(() => issues.defer(id)) },
    retryNow: (id) => { void act(() => issues.retryNow(id), true) },
    viewFile: setPreview,
  }

  return (
    <ListScreen
      title={fr.issues.title}
      onBack={() => router.back()}
      header={(
        <>
          {data.length > 0 ? <Banner tone="info" message={fr.issues.hint} /> : null}
          {failed ? <Banner tone="danger" message={fr.issues.actionFailed} testID="issues-failed" /> : null}
        </>
      )}
      data={data}
      keyExtractor={(issue) => issue.operationId}
      renderItem={(issue) => <IssueCard issue={issue} referentials={referentials} actions={actions} />}
      empty={loading ? <LoadingSkeleton variant="card" rows={2} /> : <EmptyState icon="checkCircle" title={fr.issues.empty} testID="issues-empty" />}
    >
      <ProofPreview path={preview} onClose={() => setPreview(null)} />
    </ListScreen>
  )
}
