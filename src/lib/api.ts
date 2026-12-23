import type { ConditionalRule, FieldType, HttpMethod, LatencyConfig, MockAuthConfig, TypeFieldDef } from '@server/types/domain'

export type { ConditionalRule, FieldType, HttpMethod, LatencyConfig, MockAuthConfig, TypeFieldDef }

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  role: 'admin' | 'editor' | 'viewer'
  active?: boolean
  createdAt?: string
}

export interface Invite {
  id: string
  email: string
  role: 'admin' | 'editor' | 'viewer'
  token: string
  expiresAt: string
}

export interface Application {
  id: string
  name: string
  slug: string
  colorHex: string
  baseUrl: string
  allowInsecureTls: boolean
  defaultHeaders: Record<string, string>
  createdAt: string
}

export interface TypeModel {
  id: string
  name: string
  description: string
  fields: TypeFieldDef[]
  recordCount: number
  createdAt: string
}

export interface TypeRecord {
  id: string
  typeId: string
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface EndpointModel {
  id: string
  method: HttpMethod
  path: string
  summary: string
  enabled: boolean
  mode: 'mock' | 'proxy'
  proxyAppId: string | null
  proxyPathRewrite: string
  typeId: string | null
  ownerId: string | null
  usedByAppIds: string[]
  validatePayload: boolean
  mockAuth: MockAuthConfig
  latency: LatencyConfig
  conditionals: ConditionalRule[]
  createdAt: string
}

export interface MediaAsset {
  id: string
  filename: string
  originalName: string
  mimeType: string
  sizeBytes: number
  width: number | null
  height: number | null
  url: string
  createdAt: string
}

export interface TrafficLog {
  id: string
  timestamp: number
  method: string
  path: string
  mode: 'mock' | 'proxy' | 'unmatched'
  endpointId?: string | null
  matchedRule?: string | null
  proxyTarget?: string | null
  status: number
  durationMs: number
  reqHeaders: Record<string, string>
  reqBody?: unknown
  resHeaders: Record<string, string>
  resBody?: unknown
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  })

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}))
    const message = errBody.statusMessage || errBody.message || errBody.error || `Request failed (${res.status})`
    throw new Error(message)
  }

  return res.json() as Promise<T>
}

export type RegistrationMode = 'closed' | 'invite_only' | 'open'

export const api = {
  auth: {
    status: () => request<{ initialized: boolean; user: User | null; registrationMode: RegistrationMode }>('/_api/auth/status'),
    setup: (data: { email: string; firstName: string; lastName: string; password: string }) =>
      request<{ user: User; token: string }>('/_api/auth/setup', { method: 'POST', body: JSON.stringify(data) }),
    login: (data: { email: string; password: string }) =>
      request<{ user: User; token: string }>('/_api/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    register: (data: { email: string; firstName: string; lastName: string; password: string }) =>
      request<{ user: User; token: string }>('/_api/auth/register', { method: 'POST', body: JSON.stringify(data) }),
    logout: () => request<{ ok: boolean }>('/_api/auth/logout', { method: 'POST' }),
    acceptInvite: (data: { token: string; firstName: string; lastName: string; password: string }) =>
      request<{ user: User; token: string }>('/_api/auth/accept-invite', { method: 'POST', body: JSON.stringify(data) }),
  },
  settings: {
    get: () => request<{ registrationMode: RegistrationMode }>('/_api/settings'),
    update: (data: { registrationMode: RegistrationMode }) =>
      request<{ registrationMode: RegistrationMode }>('/_api/settings', { method: 'PATCH', body: JSON.stringify(data) }),
  },
  accounts: {
    list: () => request<{ accounts: User[]; invites: Invite[] }>('/_api/accounts'),
    invite: (data: { email: string; role: 'admin' | 'editor' | 'viewer' }) =>
      request<Invite>('/_api/accounts/invite', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { role?: 'admin' | 'editor' | 'viewer'; active?: boolean }) =>
      request<{ ok: boolean }>(`/_api/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    remove: (id: string) => request<{ ok: boolean }>(`/_api/accounts/${id}`, { method: 'DELETE' }),
  },
  applications: {
    list: () => request<Application[]>('/_api/applications'),
    create: (data: Partial<Application>) =>
      request<Application>('/_api/applications', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: Partial<Application>) =>
      request<{ ok: boolean }>(`/_api/applications/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id: string) => request<{ ok: boolean }>(`/_api/applications/${id}`, { method: 'DELETE' }),
  },
  types: {
    list: () => request<TypeModel[]>('/_api/types'),
    create: (data: { name: string; description: string; fields: TypeFieldDef[] }) =>
      request<TypeModel>('/_api/types', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: { name: string; description: string; fields: TypeFieldDef[] }) =>
      request<{ ok: boolean }>(`/_api/types/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id: string) => request<{ ok: boolean }>(`/_api/types/${id}`, { method: 'DELETE' }),
    records: (id: string) => request<TypeRecord[]>(`/_api/types/${id}/records`),
    createRecord: (id: string, data: Record<string, unknown>) =>
      request<TypeRecord>(`/_api/types/${id}/records`, { method: 'POST', body: JSON.stringify(data) }),
    updateRecord: (typeId: string, recordId: string, data: Record<string, unknown>) =>
      request<TypeRecord>(`/_api/types/${typeId}/records/${recordId}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteRecord: (typeId: string, recordId: string) =>
      request<{ ok: boolean }>(`/_api/types/${typeId}/records/${recordId}`, { method: 'DELETE' }),
    seed: (id: string, count: number, replace = false) =>
      request<{ seeded: number }>(`/_api/types/${id}/seed`, {
        method: 'POST',
        body: JSON.stringify({ count, replace }),
      }),
  },
  endpoints: {
    list: () => request<EndpointModel[]>('/_api/endpoints'),
    create: (data: Omit<EndpointModel, 'id' | 'ownerId' | 'createdAt'>) =>
      request<EndpointModel>('/_api/endpoints', { method: 'POST', body: JSON.stringify(data) }),
    bulkCreate: (endpoints: Array<Omit<EndpointModel, 'id' | 'ownerId' | 'createdAt'>>) =>
      request<{ created: number; ids: string[] }>('/_api/endpoints/bulk', {
        method: 'POST',
        body: JSON.stringify({ endpoints }),
      }),
    update: (id: string, data: Omit<EndpointModel, 'id' | 'ownerId' | 'createdAt'>) =>
      request<{ ok: boolean }>(`/_api/endpoints/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id: string) => request<{ ok: boolean }>(`/_api/endpoints/${id}`, { method: 'DELETE' }),
  },
  importer: {
    preview: (spec: string) =>
      request<{ preview: { detectedVersion: string; title: string; version: string; types: Array<{ name: string; fields: TypeFieldDef[] }>; endpoints: Array<{ method: string; path: string; summary: string; typeName: string | null }> } }>(
        '/_api/import/openapi',
        { method: 'POST', body: JSON.stringify({ spec, commit: false }) }
      ),
    commit: (spec: string, seedCount: number) =>
      request<{ committed: boolean; detectedVersion: string; typesCreated: number; endpointsCreated: number; recordsSeeded: number }>(
        '/_api/import/openapi',
        { method: 'POST', body: JSON.stringify({ spec, commit: true, seedCount }) }
      ),
  },
  media: {
    list: () => request<MediaAsset[]>('/_api/media'),
    upload: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return request<MediaAsset>('/_api/media', { method: 'POST', body: form })
    },
    remove: (id: string) => request<{ ok: boolean }>(`/_api/media/${id}`, { method: 'DELETE' }),
  },
  traffic: {
    list: (limit = 100) => request<TrafficLog[]>(`/_api/traffic?limit=${limit}`),
    clear: () => request<{ ok: boolean }>('/_api/traffic', { method: 'DELETE' }),
  },
}
