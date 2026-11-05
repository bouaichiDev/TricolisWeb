import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { mobileDevicesApi } from '../api/mobileDevices.api'
import type { MobileDeviceFilters } from '../types/mobileDevice'

const KEY = 'mobile-devices'

export function useMobileDevices(filters: MobileDeviceFilters) {
  return useQuery({
    queryKey: [KEY, filters],
    queryFn: () => mobileDevicesApi.list(filters),
    placeholderData: (previous) => previous,
  })
}

export function useRevokeMobileDevice() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => mobileDevicesApi.revoke(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [KEY] })
      toast.success(t('users.devices.revoked'))
    },
  })
}
