/** Un appareil de l'application mobile, relevé sur `MobileDeviceResource`. */
export interface MobileDevice {
  id: string
  name: string
  platform: string
  appVersion: string | null
  lastSeenAt: string | null
  revokedAt: string | null
  createdAt: string | null
  user: { id: string; fullName: string | null; email: string | null }
}

export interface MobileDeviceFilters {
  page: number
  perPage: number
  search?: string
  /** Le compte (`user_id`), pas le rattachement : un appareil appartient à un compte. */
  userId?: string
}
