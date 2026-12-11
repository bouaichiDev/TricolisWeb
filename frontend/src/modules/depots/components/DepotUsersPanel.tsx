import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useDepotUserMutations, useDepotUsers } from '@/modules/receptions/hooks/useReceptions'
import { useMemberList } from '@/modules/users/hooks/useMembers'
import { memberFullName } from '@/modules/users/types/member'
import { Button } from '@/shared/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'

/**
 * Les agents rattachés à un dépôt : ils y voient et constatent les
 * réceptions. Le rattachement ne se fait qu'ici, au back-office.
 */
export function DepotUsersPanel({ depotId }: { depotId: string }) {
  const { t } = useTranslation()
  const users = useDepotUsers(depotId)
  const members = useMemberList({ page: 1, perPage: 100 })
  const { add, remove } = useDepotUserMutations(depotId)
  const [memberId, setMemberId] = useState('')
  const attached = new Set((users.data ?? []).map((link) => link.organizationUserId))
  const candidates = (members.data?.data ?? []).filter((member) => !attached.has(member.id))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <Select value={memberId} onValueChange={setMemberId}>
          <SelectTrigger className="w-72" aria-label={t('receptions.depotUsers.member')}>
            <SelectValue placeholder={t('receptions.depotUsers.member')} />
          </SelectTrigger>
          <SelectContent>
            {candidates.map((member) => (
              <SelectItem key={member.id} value={member.id}>{memberFullName(member)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button disabled={memberId === '' || add.isPending} onClick={() => add.mutate(memberId, { onSuccess: () => setMemberId('') })}>
          {t('receptions.depotUsers.add')}
        </Button>
      </div>

      {(users.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('receptions.depotUsers.empty')}</p>
      ) : (
        <ul className="divide-y" aria-label={t('receptions.depotUsers.title')}>
          {(users.data ?? []).map((link) => (
            <li key={link.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>
                {link.user ? `${link.user.firstName} ${link.user.lastName}` : '—'}
                <span className="text-muted-foreground"> · {link.user?.email}</span>
              </span>
              <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(link.id)}>
                {t('receptions.depotUsers.remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
