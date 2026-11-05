import { StyleSheet, View } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { MEDIA_FAILED } from '@/offline/outboxHolds'
import type { Referentials } from '@/offline/transport'
import { issueSubject, issueValues } from '@/sync/issueLabels'
import type { QueuedIssue } from '@/sync/issueQueue'
import { Button, Card, Icon, spacing, Text, type, usePalette } from '@/ui'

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
  const small = [styles.small, { color: palette.muted }]
  const strong = [styles.small, { color: palette.text }]

  return (
    <Card tone={decided ? 'neutral' : 'warning'} testID={`issue-${id}`}>
      <View style={styles.head}>
        <Icon name={decided ? 'refresh' : 'alert'} size={18} color={decided ? palette.muted : palette.warning} />
        <Text style={[styles.type, { color: palette.text }]}>{`${fr.sync.types[issue.type] ?? issue.type} : ${state}`}</Text>
      </View>
      {subject !== '' ? <Text style={strong} testID={`issue-subject-${id}`}>{subject}</Text> : null}
      <Text style={small}>{fr.issues.at(formatDateTime(issue.occurredAt))}</Text>
      {issue.message ? <Text style={[styles.small, { color: palette.danger }]}>{issue.message}</Text> : null}
      {server !== '' ? <Text style={strong} testID={`issue-server-${id}`}>{fr.issues.server(server)}</Text> : null}
      {local !== '' ? <Text style={strong} testID={`issue-local-${id}`}>{fr.issues.local(local)}</Text> : null}
      {issue.media.length > 0 ? <Text style={small} testID={`issue-files-${id}`}>{fr.issues.files(issue.media.length)}</Text> : null}
      {decided && issue.retryAt !== null ? <Text style={small} testID={`issue-next-try-${id}`}>{fr.issues.nextTry(formatDateTime(issue.retryAt))}</Text> : null}
      {issue.deferred ? <Text style={small} testID={`issue-deferred-${id}`}>{fr.issues.deferred}</Text> : null}
      {!issue.resendable && !decided ? <Text style={small}>{fr.issues.redo}</Text> : null}
      <View style={styles.actions}>
        {issue.resendable ? <Button label={fr.issues.resend} icon="refresh" inline onPress={() => actions.resend(id)} testID={`issue-resend-${id}`} /> : null}
        {decided ? <Button label={fr.issues.retryNow} icon="refresh" variant="secondary" inline onPress={() => actions.retryNow(id)} testID={`issue-retry-${id}`} /> : null}
        {issue.dismissible ? <Button label={fr.issues.keepServer} icon="server" variant="secondary" inline onPress={() => actions.keepServer(id)} testID={`issue-keep-${id}`} /> : null}
        {issue.media.map((file, index) => (
          <Button key={file.sha256} label={fr.issues.viewFile(index + 1)} icon="image" variant="secondary" inline onPress={() => actions.viewFile(file.path)} testID={`issue-view-${id}-${index}`} />
        ))}
        {!decided && !issue.deferred ? <Button label={fr.issues.later} icon="clock" variant="tertiary" inline onPress={() => actions.later(id)} testID={`issue-later-${id}`} /> : null}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  type: { ...type.label, flexShrink: 1 },
  small: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
})
