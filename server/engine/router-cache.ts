import { addRoute, createRouter, findRoute, type RouterContext } from 'rou3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { ConditionalRule, HttpMethod, LatencyConfig, MockAuthConfig } from '../types/domain'

export interface CompiledEndpoint {
  id: string
  method: HttpMethod
  path: string
  summary: string
  enabled: boolean
  mode: 'mock' | 'proxy'
  proxyAppId: string | null
  proxyPathRewrite: string
  typeId: string | null
  validatePayload: boolean
  mockAuth: MockAuthConfig
  latency: LatencyConfig
  conditionals: ConditionalRule[]
}

let router: RouterContext<CompiledEndpoint> | null = null

export function normalizeEndpointPath(raw: string): string {
  let clean = raw.trim()
  if (clean.startsWith('/services/')) clean = clean.slice('/services/'.length)
  else if (clean.startsWith('services/')) clean = clean.slice('services/'.length)
  clean = clean.replace(/^\/+/, '').replace(/\/+$/, '')
  // Convert OpenAPI {id} style params to :id for rou3
  clean = clean.replace(/\{([^}]+)\}/g, ':$1')
  return '/' + clean
}

export async function rebuildEndpointRouter(): Promise<RouterContext<CompiledEndpoint>> {
  const db = getDb()
  const rows = await db
    .select()
    .from(schema.endpoints)
    .where(eq(schema.endpoints.enabled, true))

  const next = createRouter<CompiledEndpoint>()
  for (const row of rows) {
    const compiled: CompiledEndpoint = {
      id: row.id,
      method: row.method,
      path: normalizeEndpointPath(row.path),
      summary: row.summary,
      enabled: row.enabled,
      mode: row.mode,
      proxyAppId: row.proxyAppId,
      proxyPathRewrite: row.proxyPathRewrite,
      typeId: row.typeId,
      validatePayload: row.validatePayload,
      mockAuth: JSON.parse(row.mockAuthJson || '{"type":"none"}'),
      latency: JSON.parse(row.latencyJson || '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}'),
      conditionals: JSON.parse(row.conditionalsJson || '[]'),
    }
    addRoute(next, compiled.method, compiled.path, compiled)
  }

  router = next
  return next
}

export function invalidateEndpointRouter() {
  router = null
}

export async function matchEndpoint(
  method: string,
  serviceSubPath: string
): Promise<{ endpoint: CompiledEndpoint; params: Record<string, string> } | null> {
  if (!router) {
    await rebuildEndpointRouter()
  }
  const normalized = normalizeEndpointPath(serviceSubPath)
  const matched = findRoute(router!, method.toUpperCase(), normalized)
  if (!matched) return null
  return {
    endpoint: matched.data,
    params: (matched.params as Record<string, string>) || {},
  }
}
