/** L'itinéraire calculé au serveur (`DriverTours` : `route`), gardé tel quel dans SQLite pour le hors-ligne. */
export interface RouteFacts {
  computedAt: string
  expiresAt: string | null
  provider: string | null
  distanceMeters: number | null
  drivingSeconds: number | null
  serviceSeconds: number | null
  waitingSeconds: number | null
  breakSeconds: number | null
  totalSeconds: number | null
  endAt: string | null
  departureAt?: string | null
  start: RoutePlace | null
  end: RoutePlace | null
  /** Le tracé simplifié, `[lat, lng]`. */
  geometry: [number, number][]
  /** `false` : un tronçon n'a pas pu être calculé, les totaux sont des minimums. */
  complete: boolean
}

export interface RoutePlace extends RouteLegEnd {
  name: string | null
  lat: number
  lng: number
}

/** L'estimation d'un arrêt (`StopRows` : `estimate`). */
export interface StopEstimate {
  arrivalAt: string | null
  serviceStartAt?: string | null
  serviceSeconds?: number | null
  departureAt: string | null
  legDistanceMeters: number | null
  legSeconds: number | null
  waitingSeconds: number | null
  late: boolean
}

interface EstimatedStop {
  id: string
  estimate?: StopEstimate | null
}

/**
 * Ce qui reste à rouler : les tronçons des arrêts pas encore faits, puis le retour au point d'arrivée (`end`).
 * Un tronçon inconnu rend le reste incomplet, jamais inventé.
 */
export function remaining(stops: readonly EstimatedStop[], done: ReadonlySet<string>, end?: RouteLegEnd | null): { distanceMeters: number | null; seconds: number | null; complete: boolean } {
  let distance = 0
  let seconds = 0
  let complete = true
  let any = false
  const add = (meters: number | null | undefined, legSeconds: number | null | undefined, waiting = 0) => {
    if (meters == null || legSeconds == null) { complete = false; return }
    any = true
    distance += meters
    seconds += legSeconds + waiting
  }
  for (const stop of stops) {
    if (!done.has(stop.id)) add(stop.estimate?.legDistanceMeters, stop.estimate?.legSeconds, stop.estimate?.waitingSeconds ?? 0)
  }
  if (end !== undefined) add(end?.legDistanceMeters, end?.legSeconds)
  return any ? { distanceMeters: distance, seconds, complete } : { distanceMeters: null, seconds: null, complete: false }
}

/** Le dernier tronçon, du dernier arrêt au point d'arrivée. */
export interface RouteLegEnd {
  legDistanceMeters?: number | null
  legSeconds?: number | null
}

export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds == null) return '—'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}`
}

export interface NavigationApp {
  key: 'google' | 'waze' | 'apple'
  label: string
  url: string
}

/**
 * Les applications de navigation à qui confier le guidage : Tricolis n'embarque pas de navigation guidée (pas de moteur cartographique hors ligne,
 * et la licence TomTom l'exclut sans accord séparé). Sans réseau, ces applications ne guident que si leurs cartes sont téléchargées.
 */
export function navigationApps(lat: number, lng: number, os: string): NavigationApp[] {
  const point = `${lat},${lng}`
  const apps: NavigationApp[] = [
    { key: 'google', label: 'Google Maps', url: `https://www.google.com/maps/dir/?api=1&destination=${point}&travelmode=driving` },
    { key: 'waze', label: 'Waze', url: `https://waze.com/ul?ll=${point}&navigate=yes` },
  ]
  if (os === 'ios') apps.push({ key: 'apple', label: 'Plans', url: `maps://?daddr=${point}&dirflg=d` })
  return apps
}

/** Projette des points sur un cadre : une carte schématique, sans tuiles ni réseau, à l'échelle de la tournée. */
export function project(points: readonly [number, number][], width: number, height: number, margin = 16): (point: [number, number]) => [number, number] {
  const lats = points.map(([lat]) => lat)
  const lngs = points.map(([, lng]) => lng)
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
  // Une longitude rapetisse avec la latitude : sans cette correction, la carte serait étirée.
  const squash = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180))
  const spanX = Math.max((maxLng - minLng) * squash, 1e-6)
  const spanY = Math.max(maxLat - minLat, 1e-6)
  const scale = Math.min((width - 2 * margin) / spanX, (height - 2 * margin) / spanY)
  const offsetX = (width - spanX * scale) / 2
  const offsetY = (height - spanY * scale) / 2

  return ([lat, lng]) => [offsetX + (lng - minLng) * squash * scale, height - (offsetY + (lat - minLat) * scale)]
}
