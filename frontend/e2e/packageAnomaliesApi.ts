import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'

import { ADMIN } from './support'

const API = process.env.E2E_API_URL ?? 'http://localhost:8001/api/v1'

export interface PreparedPackages {
  context: APIRequestContext
  headers: Record<string, string>
  barcodes: [string, string]
  packageIds: [string, string]
}

async function ok(label: string, response: Awaited<ReturnType<APIRequestContext['get']>>) {
  expect(response.ok(), `${label} : ${await response.text()}`).toBeTruthy()

  return (await response.json()) as { data: never }
}

/**
 * Une commande et ses deux colis, posés par l'API : le préalable du parcours. Aucun article de
 * catalogue : des colis transportés, sans stock tenu. Les données se distinguent par l'horodatage.
 */
export async function preparePackages(): Promise<PreparedPackages> {
  const context = await playwrightRequest.newContext()
  const login = await ok('connexion API', await context.post(`${API}/auth/login`, {
    data: { email: ADMIN.email, password: ADMIN.password, deviceName: 'e2e' },
  }))
  const authed = { Authorization: `Bearer ${(login.data as { token: string }).token}` }
  const me = await ok('profil', await context.get(`${API}/auth/me`, { headers: authed }))
  const { organizations } = (me.data as { user: { organizations: Array<{ id: string }> } }).user
  const headers = { ...authed, 'X-Organization-Id': organizations[0].id }
  const stamp = Date.now()
  const barcodes: [string, string] = [`ANO-${stamp}-1`, `ANO-${stamp}-2`]

  // Le semis de test ne pose aucune commande : le client, l'adresse et la commande naissent ici.
  const post = async (label: string, path: string, data: Record<string, unknown>) => ok(label, await context.post(`${API}${path}`, { headers, data }))
  const list = async (label: string, path: string) => (await ok(label, await context.get(`${API}${path}`, { headers }))).data as Array<{ id: string }>
  const customer = await post('création client', '/customers', { code: `ANO${stamp}`, name: `Client anomalies ${stamp}`, status: 'active' })
  const address = await post('création adresse', '/addresses', { name: `Quai ${stamp}`, addressLine1: '1 rue du Quai', postalCode: '1000', city: 'Lausanne', countryCode: 'CH' })
  const services = await list('prestations', '/services')
  const service = services[0] ?? (await post('création prestation', '/services', {
    code: `ANO${stamp}`, name: 'Livraison', unit: 'colis', defaultDurationMinutes: 10, billableToCustomer: false, payableToProvider: false, requiresAddress: true, requiresContact: false, status: 'active',
  })).data as { id: string }
  const order = await post('création commande', '/orders', {
    customerId: (customer.data as { id: string }).id,
    agencyId: (await list('agences', '/agencies'))[0].id,
    orderDate: new Date().toISOString(),
    lines: [{ name: 'Marchandise hors catalogue', quantity: 2 }],
    packages: barcodes.map((barcode, index) => ({ key: `P${index}`, barcode, description: 'Colis du parcours' })),
    services: [{
      serviceId: service.id, addressId: (address.data as { id: string }).id, serviceNumber: `ANO-${stamp}`, sequence: 1, requestedDate: new Date().toISOString().slice(0, 10),
      quantity: 2, unit: 'colis', requiredTimeMinutes: 10, remainingTimeMinutes: 10, weight: 1, volume: 0.1, packageCount: 2,
    }],
  })
  const created = await list('colis', `/orders/${(order.data as { id: string }).id}/packages?sort=barcode&direction=asc`)
  const packageIds = created.map((entry) => entry.id)
  expect(packageIds, 'la commande porte ses deux colis').toHaveLength(2)

  return { context, headers, barcodes, packageIds: packageIds as [string, string] }
}

/** Une anomalie déjà ouverte : le second colis du parcours. */
export async function openAnomaly(prepared: PreparedPackages, index: 0 | 1, reason: string): Promise<string> {
  const anomaly = await ok('ouverture anomalie', await prepared.context.post(`${API}/package-anomalies`, {
    headers: prepared.headers, data: { packageId: prepared.packageIds[index], type: 'missing', reason },
  }))

  return (anomaly.data as { id: string }).id
}
