import { randomUUID } from 'node:crypto'

import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'

import { ADMIN } from './support'

const API = process.env.E2E_API_URL ?? 'http://localhost:8001/api/v1'

export interface PreparedDriver {
  driverName: string
  driverCode: string
  providerName: string
}

async function ok(label: string, response: Awaited<ReturnType<APIRequestContext['get']>>) {
  expect(response.ok(), `${label} : ${await response.text()}`).toBeTruthy()

  return (await response.json().catch(() => ({}))) as { data: never }
}

async function adminHeaders(context: APIRequestContext) {
  const login = await ok('connexion API', await context.post(`${API}/auth/login`, {
    data: { email: ADMIN.email, password: ADMIN.password, deviceName: 'e2e' },
  }))
  const authed = { Authorization: `Bearer ${(login.data as { token: string }).token}` }
  const me = await ok('profil', await context.get(`${API}/auth/me`, { headers: authed }))
  const { organizations } = (me.data as { user: { organizations: Array<{ id: string }> } }).user

  return { ...authed, 'X-Organization-Id': organizations[0].id }
}

/** Un fournisseur et son chauffeur, avec un compte. Les données se distinguent par l'horodatage. */
export async function prepareDriver(): Promise<PreparedDriver & { context: APIRequestContext; headers: Record<string, string>; email: string; memberUserId: string }> {
  const context = await playwrightRequest.newContext()
  const headers = await adminHeaders(context)
  const stamp = Date.now()
  const providerName = `Transports E2E ${stamp}`
  const email = `chauffeur-${stamp}@e2e.test`

  const provider = await ok('création fournisseur', await context.post(`${API}/providers`, {
    headers, data: { code: `E2E${stamp}`, name: providerName, status: 'active' },
  }))
  const driverCode = `DRV${stamp}`
  const driver = await ok('création chauffeur', await context.post(`${API}/drivers`, {
    headers,
    data: { providerId: (provider.data as { id: string }).id, code: driverCode, firstName: 'Temps', lastName: `E2E ${stamp}`, email, status: 'active' },
  }))
  const created = driver.data as { name: string; userId: string }

  return { context, headers, email, memberUserId: created.userId, driverName: created.name, driverCode, providerName }
}

/**
 * Une pause commencée la veille et jamais terminée, déclarée **comme le fait
 * l'application** : par `/mobile/sync/operations`, au nom du chauffeur. Une activité
 * créée au back-office serait déjà relue, donc sans anomalie.
 */
export async function prepareOvernightBreak(startedAt: Date): Promise<PreparedDriver> {
  const prepared = await prepareDriver()
  const { context, headers, email, memberUserId } = prepared
  const password = `Tricolis!${Date.now()}`

  const members = await ok('recherche du membre', await context.get(`${API}/organization-users?search=${encodeURIComponent(email)}`, { headers }))
  const member = (members.data as Array<{ id: string; userId: string }>).find((entry) => entry.userId === memberUserId)
  expect(member, 'le chauffeur a un rattachement à l’organisation').toBeDefined()
  await ok('pose du mot de passe', await context.put(`${API}/organization-users/${member?.id}/password`, {
    headers, data: { password, password_confirmation: password },
  }))

  // Un compte de chauffeur naît « invité » : l'activer est ce que fait le premier accès, ici posé par l'administrateur.
  await ok('activation du compte', await context.patch(`${API}/users/${memberUserId}`, { headers, data: { status: 'active' } }))
  await ok('activation du rattachement', await context.patch(`${API}/organization-users/${member?.id}`, { headers, data: { status: 'active' } }))

  const login = await ok('connexion mobile', await context.post(`${API}/mobile/auth/login`, {
    data: { email, password, deviceUid: `e2e-${randomUUID()}`, deviceName: 'Parcours E2E', platform: 'android', appVersion: '1.0.0' },
  }))
  const settings = await ok('réglages des temps', await context.get(`${API}/driver-activities/settings`, { headers }))
  const breakType = (settings.data as { types: Array<{ code: string; role: string | null }> }).types.find((type) => type.role === 'break')
  expect(breakType, 'un type de pause est servi').toBeDefined()

  const results = await ok('déclaration de la pause', await context.post(`${API}/mobile/sync/operations`, {
    headers: { Authorization: `Bearer ${(login.data as { token: string }).token}` },
    data: {
      protocol: 1,
      operations: [{
        operationId: randomUUID(), type: 'driver.activity.start', dependsOn: [], entityVersion: null, target: { type: 'driver_activity' },
        occurredAtDevice: startedAt.toISOString(), payload: { activityId: randomUUID(), type: breakType?.code },
      }],
    },
  })) as unknown as { results: Array<{ result: string }> }
  expect(results.results[0].result, 'la pause est acceptée').toBe('accepted')

  await context.dispose()

  return prepared
}
