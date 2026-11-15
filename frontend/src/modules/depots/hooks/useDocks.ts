import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { type DepotDock, docksApi } from '../api/docks.api'

const key = (depotId: string) => ['depot-docks', depotId] as const
const showError = (error: Error) => toast.error(error.message)

export function useDocks(depotId: string) {
  return useQuery({ queryKey: key(depotId), queryFn: () => docksApi.list(depotId) })
}

export function useDockMutations(depotId: string) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: key(depotId) })

  return {
    create: useMutation({ mutationFn: (input: { code: string; name: string }) => docksApi.create(depotId, input), onError: showError, onSettled: refresh }),
    toggle: useMutation({
      mutationFn: (dock: DepotDock) => docksApi.update(depotId, dock.id, { status: dock.status === 'active' ? 'inactive' : 'active' }),
      onError: showError,
      onSettled: refresh,
    }),
  }
}
