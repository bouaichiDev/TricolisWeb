import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MailPlus, Send } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { PermissionGuard } from '@/app/guards/PermissionGuard'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/errors'
import { DataTable, type Column } from '@/shared/components/data/DataTable'
import { FormErrorSummary } from '@/shared/components/form/FormErrorSummary'
import { TextField } from '@/shared/components/form/TextField'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog'
import { useApiFormError } from '@/shared/hooks/useApiForm'

interface Member {
  id: string
  status: string
  statusLabel: string
  user: { email: string; firstName: string | null; lastName: string | null }
  roles: { name: string }[]
}

const invitationSchema = z.object({
  email: z.string().min(1, 'validation.required').email('validation.email').max(255, 'validation.max'),
  firstName: z.string().max(255, 'validation.max'),
  lastName: z.string().max(255, 'validation.max'),
})

type Invitation = z.infer<typeof invitationSchema>

const columns: Column<Member>[] = [
  { key: 'name', header: 'Nom', cell: ({ user }) => [user.firstName, user.lastName].filter(Boolean).join(' ') || '—' },
  { key: 'email', header: 'E-mail', cell: ({ user }) => user.email },
  { key: 'role', header: 'Rôle', cell: ({ roles }) => roles.map(({ name }) => name).join(', ') || '—' },
  { key: 'status', header: 'Statut', cell: (member) => <Badge variant="secondary">{member.statusLabel}</Badge> },
]

export function CustomerPortalAccessTab({ customerId }: { customerId: string }) {
  const [open, setOpen] = useState(false)
  const form = useForm<Invitation>({
    resolver: zodResolver(invitationSchema),
    defaultValues: { email: '', firstName: '', lastName: '' },
  })
  const { formError, handleError, setFormError, clearError } = useApiFormError(form)
  const queryClient = useQueryClient()
  const queryKey = ['customers', customerId, 'portal-users']
  const path = `/customers/${customerId}/portal-users`
  const members = useQuery({ queryKey, queryFn: () => api.get<{ data: Member[] }>(path).then(({ data }) => data) })
  const refresh = () => void queryClient.invalidateQueries({ queryKey })
  const invite = useMutation({
    mutationFn: (values: Invitation) => api.post(`${path}/invite`, values),
    onSuccess: () => {
      refresh()
      toast.success('Invitation envoyée.')
    },
  })
  const resend = useMutation({
    mutationFn: (memberId: string) => api.post(`${path}/${memberId}/resend-invitation`),
    onSuccess: () => {
      refresh()
      toast.success('Invitation renvoyée.')
    },
    onError: (error) => toast.error(error instanceof ApiError ? (Object.values(error.errors)[0]?.[0] ?? error.message) : 'Impossible de renvoyer l’invitation.'),
  })

  const submit = form.handleSubmit(async (values) => {
    clearError()
    try {
      await invite.mutateAsync(values)
      form.reset()
      setOpen(false)
    } catch (error) {
      const mailError = error instanceof ApiError ? error.errors.mail?.[0] : undefined
      if (mailError) setFormError(mailError)
      else handleError(error)
    }
  })

  return (
    <div className="flex flex-col gap-4">
      <PermissionGuard permission="customers.update">
        <div className="flex justify-end">
          <Button onClick={() => setOpen(true)}><MailPlus aria-hidden /> Inviter un compte</Button>
        </div>
      </PermissionGuard>
      <DataTable
        columns={columns}
        rows={members.data ?? []}
        rowKey={(member) => member.id}
        isLoading={members.isPending}
        error={members.error}
        onRetry={() => void members.refetch()}
        emptyMessage="Aucun compte portail pour ce client."
        actions={(member) => member.status === 'invited' && (
          <PermissionGuard permission="customers.update">
            <Button variant="ghost" size="icon" aria-label="Renvoyer l’invitation" disabled={resend.isPending} onClick={() => resend.mutate(member.id)}>
              <Send aria-hidden />
            </Button>
          </PermissionGuard>
        )}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inviter au portail client</DialogTitle>
            <DialogDescription>Le compte recevra un lien d’activation et le rôle Administrateur client.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <FormErrorSummary message={formError} />
            <TextField form={form} name="email" type="email" label="E-mail" required />
            <TextField form={form} name="firstName" label="Prénom" />
            <TextField form={form} name="lastName" label="Nom" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={invite.isPending}>Envoyer l’invitation</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
