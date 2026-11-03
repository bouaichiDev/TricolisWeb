import { StyleSheet, Text, View } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { MEDIA_FAILED } from '@/offline/outboxHolds'
import type { Referentials } from '@/offline/transport'
import { issueSubject, issueValues } from '@/sync/issueLabels'
import type { QueuedIssue } from '@/sync/issueQueue'
import { Button, radius, spacing, usePalette } from '@/ui'

export interface IssueActions {
  keepServer: (operationId: string) => void
  resend: (operationId: string) => void
  later: (operationId: string) => void
  retryNow: (operationId: string) => void
  viewFile: (path: string) => void
}

/** Une opération à traiter : de quoi il s'agit, le refus du serveur, les deux valeurs, ses fichiers et ce qu'on peut y faire. */
export function IssueCard({ issue, referentials, actions }: { issue: QueuedIssue; referentials: Referentials | null; actions: IssueActions }) {
  const palette = usePalette()
  const id = issue.operationId
  const subject = issueSubject(issue.context)
  const { server, local } = issueValues(issue, referentials)
  const decided = issue.status === 'pending'
  const stuckFile = issue.code === MEDIA_FAILED
  const state = stuckFile && decided ? fr.issues.mediaStuck : fr.issues.statuses[issue.status as keyof typeof fr.issues.statuses]

  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: decided ? palette.border : palette.warning }]} testID={`issue-${id}`}>
      <Text style={[styles.type, { color: palette.text }]}>{`${fr.sync.types[issue.type] ?? issue.type} · ${state}`}</Text>
      {subject !== '' ? <Text style={{ color: palette.text }} testID={`issue-subject-${id}`}>{subject}</Text> : null}
      <Text style={{ color: palette.muted }}>{fr.issues.at(formatDateTime(issue.occurredAt))}</Text>
      {issue.message ? <Text style={{ color: palette.danger }}>{issue.message}</Text> : null}
      {server !== '' ? <Text style={{ color: palette.text }} testID={`issue-server-${id}`}>{fr.issues.server(server)}</Text> : null}
      {local !== '' ? <Text style={{ color: palette.text }} testID={`issue-local-${id}`}>{fr.issues.local(local)}</Text> : null}
      {issue.media.length > 0 ? <Text style={{ color: palette.muted }} testID={`issue-files-${id}`}>{fr.issues.files(issue.media.length)}</Text> : null}
      {issue.media.map((file, index) => (
        <Button key={file.sha256} label={fr.issues.viewFile(index + 1)} variant="secondary" onPress={() => actions.viewFile(file.path)} testID={`issue-view-${id}-${index}`} />
      ))}
      {decided && issue.retryAt !== null ? <Text style={{ color: palette.muted }} testID={`issue-next-try-${id}`}>{fr.issues.nextTry(formatDateTime(issue.retryAt))}</Text> : null}
      {issue.deferred ? <Text style={{ color: palette.muted }} testID={`issue-deferred-${id}`}>{fr.issues.deferred}</Text> : null}
      {!issue.resendable && !decided ? <Text style={{ color: palette.muted }}>{fr.issues.redo}</Text> : null}
      {decided ? <Button label={fr.issues.retryNow} variant="secondary" onPress={() => actions.retryNow(id)} testID={`issue-retry-${id}`} /> : null}
      {issue.resendable ? <Button label={fr.issues.resend} onPress={() => actions.resend(id)} testID={`issue-resend-${id}`} /> : null}
      {issue.dismissible ? <Button label={fr.issues.keepServer} variant="secondary" onPress={() => actions.keepServer(id)} testID={`issue-keep-${id}`} /> : null}
      {!decided && !issue.deferred ? <Button label={fr.issues.later} variant="secondary" onPress={() => actions.later(id)} testID={`issue-later-${id}`} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  type: { fontWeight: '600' },
})
