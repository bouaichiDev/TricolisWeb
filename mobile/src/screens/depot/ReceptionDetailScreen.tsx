import { useState } from 'react'
import { Text } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { Finding, PackageView } from '@/depot/receptions/types'
import { statusLabel, useReception, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { useServices, useSession, useSync } from '@/runtime/AppProvider'
import { Banner, Button, ListScreen, Screen, usePalette } from '@/ui'

import { CameraScanner } from './CameraScanner'
import { CheckPackageSheet } from './CheckPackageSheet'
import { CloseReceptionSheet } from './CloseReceptionSheet'
import { PackageRow } from './PackageRow'
import { ScanField } from './ScanField'

/**
 * Le travail sur une réception : scanner (douchette ou caméra), constater,
 * trancher un conflit, clôturer. Tout s'écrit sur l'appareil puis part à la
 * synchronisation ; l'écran montre ce qui attend encore.
 */
export function ReceptionDetailScreen({ id }: { id: string }) {
  const { receptions } = useServices()
  const { state } = useSession()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: reception, loading, reload } = useReception(id)
  const [checking, setChecking] = useState<PackageView | null>(null)
  const [notice, setNotice] = useState<{ tone: 'danger' | 'success'; message: string } | null>(null)
  const [camera, setCamera] = useState(false)
  const [closing, setClosing] = useState(false)

  if (reception === null) return loading ? null : <Screen title={fr.receptions.title}><Banner tone="warning" message={fr.receptions.notFound} /></Screen>

  // Clôturée, ou clôture en attente d'envoi : plus de constat ni de nouvelle clôture.
  const open = reception.closedAt === null && !reception.closing
  const canClose = state.status === 'signedIn' && state.profile.permissions.includes('receptions.close') && open
  const closeConflict = reception.closeConflict
  const remaining = reception.packages.filter((pkg) => pkg.presence === 'expected' && pkg.local?.kind !== 'pending').length
  const done = reception.progress.received + reception.progress.missing

  async function afterWrite() {
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  function scanned(code: string) {
    const pkg = receptions.repository.findByBarcode(reception!, code)
    setNotice(pkg === null ? { tone: 'danger', message: fr.receptions.notInReception(code) } : null)
    setChecking(pkg)
  }

  async function save(found: Finding, photo?: Photo) {
    await receptions.commands.check(reception!, checking!, found, photo)
    setChecking(null)
    await afterWrite()
  }

  return (
    <ListScreen
      title={reception.displayNumber}
      subtitle={`${reception.customer.name ?? ''} · ${statusLabel(referentials, 'reception', reception.status)}`}
      footer={canClose ? <Button label={fr.receptions.close.action} variant="secondary" onPress={() => setClosing(true)} testID="close-open" /> : null}
      data={reception.packages}
      keyExtractor={(pkg) => pkg.id}
      renderItem={(pkg) => (
        <PackageRow
          pkg={pkg}
          onCheck={(target) => { if (open) setChecking(target) }}
          onKeepServer={async (operationId) => { await receptions.commands.keepServerValue(operationId); await afterWrite() }}
        />
      )}
      header={(
        <>
          <Text style={{ color: palette.text }} testID="progress">{fr.receptions.progress(done, reception.progress.total)}</Text>
          {reception.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{fr.receptions.waiting(reception.progress.waiting)}</Text> : null}
          {reception.progress.conflicts > 0 ? <Banner tone="warning" message={fr.receptions.conflicts(reception.progress.conflicts)} /> : null}
          {notice ? <Banner tone={notice.tone} message={notice.message} testID="scan-notice" /> : null}
          {reception.closing ? <Banner tone="warning" message={fr.receptions.close.pending} /> : null}
          {closeConflict ? (
            <>
              <Banner tone="warning" message={closeConflict.message ?? fr.receptions.conflict.title} />
              <Text style={{ color: palette.text }}>{fr.receptions.close.server(statusLabel(referentials, 'reception', String(closeConflict.server.status ?? '')))}</Text>
              <Button label={fr.receptions.close.keep} variant="secondary" onPress={async () => { await receptions.commands.keepServerValue(closeConflict.operationId); await afterWrite() }} testID="keep-close" />
            </>
          ) : null}
          {open ? <ScanField onCode={scanned} /> : null}
          {open ? <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} /> : null}
        </>
      )}
    >
      <CheckPackageSheet pkg={checking} onSave={save} onClose={() => setChecking(null)} />
      <CameraScanner visible={camera} onCode={scanned} onClose={() => setCamera(false)} />
      <CloseReceptionSheet
        visible={closing}
        remaining={remaining}
        onCancel={() => setClosing(false)}
        onClose={async (partial) => {
          await receptions.commands.close(reception, partial)
          setClosing(false)
          setNotice({ tone: 'success', message: fr.receptions.close.queued })
          await afterWrite()
        }}
      />
    </ListScreen>
  )
}
