import { eq, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { realtimeBus, type TrafficEvent } from '../realtime/bus'
import { matchEndpoint, type CompiledEndpoint } from './router-cache'
import { validatePayloadWithType } from './schema-compiler'
import type { ConditionIf, ConditionThen, MockAuthConfig, TypeFieldDef } from '../types/domain'

export interface DispatchInput {
  method: string
  subPath: string
  query: Record<string, string>
  headers: Record<string, string>
  body: unknown
  rawQueryString: string
}

export interface DispatchResult {
  status: number
  headers: Record<string, string>
  body: unknown
  mode: 'mock' | 'proxy' | 'unmatched'
  endpointId?: string | null
  matchedRule?: string | null
  proxyTarget?: string | null
}

function checkMockAuth(config: MockAuthConfig, headers: Record<string, string>): { ok: boolean; user?: string } {
  if (!config || config.type === 'none') return { ok: true }
  const lowerHeaders: Record<string, string> = {}
  for (const [k, val] of Object.entries(headers)) {
    lowerHeaders[k.toLowerCase()] = val
  }

  if (config.type === 'bearer') {
    const auth = lowerHeaders['authorization'] || ''
    if (!auth.startsWith('Bearer ')) return { ok: false }
    const token = auth.slice(7).trim()
    if (config.token && token !== config.token) return { ok: false }
    return { ok: true, user: token }
  }

  if (config.type === 'apiKey') {
    const headerName = (config.headerName || 'x-api-key').toLowerCase()
    const provided = lowerHeaders[headerName]
    if (!provided) return { ok: false }
    if (config.token && provided !== config.token) return { ok: false }
    return { ok: true, user: provided }
  }

  if (config.type === 'basic') {
    const auth = lowerHeaders['authorization'] || ''
    if (!auth.startsWith('Basic ')) return { ok: false }
    try {
      const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8')
      const [u, p] = decoded.split(':')
      if (config.username && u !== config.username) return { ok: false }
      if (config.password && p !== config.password) return { ok: false }
      return { ok: true, user: u }
    } catch {
      return { ok: false }
    }
  }

  return { ok: true }
}

function compareValues(actual: unknown, operator: string | undefined, expected: string | undefined): boolean {
  const op = operator || 'eq'
  if (op === 'exists') return actual !== undefined && actual !== null && actual !== ''
  const aStr = actual === undefined || actual === null ? '' : String(actual)
  const eStr = expected ?? ''
  switch (op) {
    case 'eq':
      return aStr === eStr
    case 'neq':
      return aStr !== eStr
    case 'contains':
      return aStr.toLowerCase().includes(eStr.toLowerCase())
    case 'gt':
      return Number(actual) > Number(expected)
    case 'lt':
      return Number(actual) < Number(expected)
    default:
      return aStr === eStr
  }
}

function getNestedValue(obj: unknown, keyPath: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined
  const parts = keyPath.split('.')
  let cur: unknown = obj
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return cur
}

function evaluateCondition(
  cond: ConditionIf,
  ctx: {
    params: Record<string, string>
    query: Record<string, string>
    headers: Record<string, string>
    body: unknown
    mockUser?: string
  }
): boolean {
  switch (cond.type) {
    case '*':
      return true
    case 'pathParam':
      return compareValues(cond.key ? ctx.params[cond.key] : undefined, cond.operator, cond.value)
    case 'queryParam':
      return compareValues(cond.key ? ctx.query[cond.key] : undefined, cond.operator, cond.value)
    case 'header': {
      const target = (cond.key || '').toLowerCase()
      const found = Object.entries(ctx.headers).find(([k]) => k.toLowerCase() === target)?.[1]
      return compareValues(found, cond.operator, cond.value)
    }
    case 'bodyExact':
      try {
        return JSON.stringify(ctx.body) === JSON.stringify(JSON.parse(cond.value || 'null'))
      } catch {
        return String(ctx.body) === (cond.value ?? '')
      }
    case 'bodyKey':
      return compareValues(cond.key ? getNestedValue(ctx.body, cond.key) : undefined, cond.operator, cond.value)
    case 'mockUser':
      return compareValues(ctx.mockUser, cond.operator, cond.value)
    default:
      return false
  }
}

function resolveTagExpression(
  expr: string,
  params: Record<string, string>,
  query: Record<string, string>,
  headers: Record<string, string>,
  body: unknown
): unknown {
  const clean = expr.trim()
  if (clean.startsWith('params.')) return params[clean.slice(7)]
  if (clean.startsWith('query.')) return query[clean.slice(6)]
  if (clean.startsWith('body.')) return getNestedValue(body, clean.slice(5))
  if (clean.startsWith('header.')) {
    const key = clean.slice(7).toLowerCase()
    return Object.entries(headers).find(([k]) => k.toLowerCase() === key)?.[1]
  }
  return undefined
}

function interpolateTemplate(
  raw: string,
  params: Record<string, string>,
  query: Record<string, string>,
  headers: Record<string, string>,
  body: unknown
): string {
  return raw.replace(/\{\{\s*([^}]+)\s*\}\}/g, (match, expr: string) => {
    const val = resolveTagExpression(expr, params, query, headers, body)
    if (val === undefined || val === null) return match
    return typeof val === 'object' ? JSON.stringify(val) : String(val)
  })
}

function resolveDynamicValue(
  raw: string | undefined,
  params: Record<string, string>,
  query: Record<string, string>,
  headers: Record<string, string> = {},
  body: unknown = undefined
): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (trimmed.startsWith('{{') && trimmed.endsWith('}}')) {
    const val = resolveTagExpression(trimmed.slice(2, -2), params, query, headers, body)
    return val === undefined || val === null ? '' : String(val)
  }
  if (trimmed.startsWith('params.') || trimmed.startsWith('query.') || trimmed.startsWith('body.') || trimmed.startsWith('header.')) {
    const val = resolveTagExpression(trimmed, params, query, headers, body)
    return val === undefined || val === null ? '' : String(val)
  }
  if (trimmed.startsWith(':')) {
    const key = trimmed.slice(1)
    return params[key] ?? query[key] ?? trimmed
  }
  return raw
}

async function executeProxy(
  endpoint: CompiledEndpoint,
  input: DispatchInput,
  params: Record<string, string>
): Promise<DispatchResult> {
  const db = getDb()
  if (!endpoint.proxyAppId) {
    return {
      status: 502,
      headers: { 'content-type': 'application/json' },
      body: { error: 'Proxy endpoint has no target Application configured' },
      mode: 'proxy',
      endpointId: endpoint.id,
    }
  }

  const [app] = await db
    .select()
    .from(schema.applications)
    .where(eq(schema.applications.id, endpoint.proxyAppId))
    .limit(1)

  if (!app || !app.baseUrl) {
    return {
      status: 502,
      headers: { 'content-type': 'application/json' },
      body: { error: 'Target Application not found or missing baseUrl' },
      mode: 'proxy',
      endpointId: endpoint.id,
    }
  }

  let targetPath = endpoint.proxyPathRewrite ? endpoint.proxyPathRewrite : '/' + input.subPath.replace(/^\/+/, '')
  for (const [k, v] of Object.entries(params)) {
    targetPath = targetPath.replace(`:${k}`, encodeURIComponent(v)).replace(`{${k}}`, encodeURIComponent(v))
  }
  const qs = input.rawQueryString ? `?${input.rawQueryString}` : ''
  const targetUrl = `${app.baseUrl.replace(/\/+$/, '')}${targetPath.startsWith('/') ? '' : '/'}${targetPath}${qs}`

  const defaultHeaders = JSON.parse(app.defaultHeadersJson || '{}') as Record<string, string>
  const forwardHeaders: Record<string, string> = { ...defaultHeaders }
  const hopByHop = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive', 'upgrade'])
  for (const [k, val] of Object.entries(input.headers)) {
    if (!hopByHop.has(k.toLowerCase())) {
      forwardHeaders[k] = val
    }
  }

  const init: RequestInit & { tls?: { rejectUnauthorized: boolean } } = {
    method: input.method,
    headers: forwardHeaders,
    tls: { rejectUnauthorized: !app.allowInsecureTls },
  }

  if (!['GET', 'HEAD'].includes(input.method.toUpperCase()) && input.body !== undefined) {
    init.body = typeof input.body === 'string' ? input.body : JSON.stringify(input.body)
    if (!Object.keys(forwardHeaders).some((k) => k.toLowerCase() === 'content-type')) {
      forwardHeaders['content-type'] = 'application/json'
    }
  }

  try {
    const upstream = await fetch(targetUrl, init)
    const contentType = upstream.headers.get('content-type') || ''
    const resHeaders: Record<string, string> = {}
    upstream.headers.forEach((val, key) => {
      if (!hopByHop.has(key.toLowerCase()) && key.toLowerCase() !== 'content-encoding') {
        resHeaders[key] = val
      }
    })

    let parsedBody: unknown
    if (contentType.includes('application/json')) {
      parsedBody = await upstream.json().catch(() => null)
    } else {
      parsedBody = await upstream.text()
    }

    return {
      status: upstream.status,
      headers: resHeaders,
      body: parsedBody,
      mode: 'proxy',
      endpointId: endpoint.id,
      proxyTarget: targetUrl,
    }
  } catch (err: unknown) {
    return {
      status: 502,
      headers: { 'content-type': 'application/json' },
      body: {
        error: 'Upstream proxy request failed',
        target: targetUrl,
        detail: err instanceof Error ? err.message : String(err),
      },
      mode: 'proxy',
      endpointId: endpoint.id,
      proxyTarget: targetUrl,
    }
  }
}

async function executeThenAction(
  then: ConditionThen,
  endpoint: CompiledEndpoint,
  input: DispatchInput,
  params: Record<string, string>
): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const db = getDb()
  const baseHeaders: Record<string, string> = {
    'content-type': 'application/json',
    ...(then.headers || {}),
  }

  if (then.type === 'returnStaticJson') {
    const rendered = then.body
      ? interpolateTemplate(then.body, params, input.query, input.headers, input.body)
      : '{}'
    let parsed: unknown = null
    try {
      parsed = JSON.parse(rendered)
    } catch {
      parsed = rendered
    }
    return { status: then.status || 200, headers: baseHeaders, body: parsed }
  }

  if (then.type === 'returnError') {
    let parsed: unknown = { error: 'Conditional error' }
    if (then.body) {
      const rendered = interpolateTemplate(then.body, params, input.query, input.headers, input.body)
      try {
        parsed = JSON.parse(rendered)
      } catch {
        parsed = { error: rendered }
      }
    }
    return { status: then.status || 400, headers: baseHeaders, body: parsed }
  }

  // Remaining actions operate on the linked Type's records
  if (!endpoint.typeId) {
    return {
      status: 500,
      headers: baseHeaders,
      body: { error: `Action "${then.type}" requires a Type linked to this endpoint` },
    }
  }

  const [typeRow] = await db.select().from(schema.types).where(eq(schema.types.id, endpoint.typeId)).limit(1)
  if (!typeRow) {
    return { status: 404, headers: baseHeaders, body: { error: 'Linked Type no longer exists' } }
  }

  const loadRecords = async () => {
    const rows = await db
      .select()
      .from(schema.typeRecords)
      .where(eq(schema.typeRecords.typeId, typeRow.id))
    return rows.map((r) => ({
      id: r.id,
      ...(JSON.parse(r.dataJson) as Record<string, unknown>),
      createdOn: r.createdAt.getTime(),
      createdBy: r.createdBy,
      updatedOn: r.updatedAt.getTime(),
      updatedBy: r.updatedBy,
      versionId: r.versionId,
    }))
  }

  switch (then.type) {
    case 'returnAllRecords': {
      const items = await loadRecords()
      return { status: then.status || 200, headers: baseHeaders, body: items }
    }

    case 'returnRecordByIndex': {
      const items = await loadRecords()
      const idx = Number.parseInt(resolveDynamicValue(then.value, params, input.query, input.headers, input.body), 10)
      if (Number.isNaN(idx) || idx < 0 || idx >= items.length) {
        return { status: 404, headers: baseHeaders, body: { error: 'Record not found at index' } }
      }
      return { status: then.status || 200, headers: baseHeaders, body: items[idx] }
    }

    case 'returnRecordByKey': {
      const items = await loadRecords()
      const key = then.key || 'id'
      const targetVal = resolveDynamicValue(then.value, params, input.query, input.headers, input.body)
      const matched = items.filter((item) => compareValues(getNestedValue(item, key), then.operator, targetVal))
      if (key === 'id') {
        if (matched.length === 0) {
          return { status: 404, headers: baseHeaders, body: { error: 'Record not found' } }
        }
        return { status: then.status || 200, headers: baseHeaders, body: matched[0] }
      }
      return { status: then.status || 200, headers: baseHeaders, body: matched }
    }

    case 'returnRecordsByQuery': {
      const items = await loadRecords()
      const filters = Array.isArray(input.body)
        ? (input.body as Array<{ fieldName: string; filterType?: string; check: string }>)
        : Object.entries(input.query).map(([fieldName, check]) => ({ fieldName, filterType: 'eq', check }))

      const matched = items.filter((item) =>
        filters.every((f) => compareValues(getNestedValue(item, f.fieldName), f.filterType || 'eq', f.check))
      )
      return { status: then.status || 200, headers: baseHeaders, body: matched }
    }

    case 'createRecord': {
      const now = new Date()
      const id = crypto.randomUUID()
      const versionId = crypto.randomUUID()
      const data = typeof input.body === 'object' && input.body !== null ? (input.body as Record<string, unknown>) : {}
      await db.insert(schema.typeRecords).values({
        id,
        typeId: typeRow.id,
        dataJson: JSON.stringify(data),
        createdBy: 'api',
        updatedBy: 'api',
        versionId,
        createdAt: now,
        updatedAt: now,
      })
      const created = {
        id,
        ...data,
        createdOn: now.getTime(),
        createdBy: 'api',
        updatedOn: now.getTime(),
        updatedBy: 'api',
        versionId,
      }
      realtimeBus.emitDataChange({
        changeType: 'CREATED',
        typeName: typeRow.name,
        typeId: typeRow.id,
        id,
        data: created,
        timestamp: now.getTime(),
      })
      return { status: then.status || 201, headers: baseHeaders, body: created }
    }

    case 'updateRecord': {
      const recordId = params.id || resolveDynamicValue(then.value, params, input.query)
      if (!recordId) {
        return { status: 400, headers: baseHeaders, body: { error: 'Missing :id path parameter for update' } }
      }
      const [existing] = await db
        .select()
        .from(schema.typeRecords)
        .where(eq(schema.typeRecords.id, recordId))
        .limit(1)
      if (!existing) {
        return { status: 404, headers: baseHeaders, body: { error: 'Record not found' } }
      }
      const merged = {
        ...(JSON.parse(existing.dataJson) as Record<string, unknown>),
        ...(typeof input.body === 'object' && input.body !== null ? (input.body as Record<string, unknown>) : {}),
      }
      const now = new Date()
      const nextVersion = crypto.randomUUID()
      await db
        .update(schema.typeRecords)
        .set({ dataJson: JSON.stringify(merged), updatedBy: 'api', versionId: nextVersion, updatedAt: now })
        .where(eq(schema.typeRecords.id, recordId))
      const updated = {
        id: recordId,
        ...merged,
        createdOn: existing.createdAt.getTime(),
        createdBy: existing.createdBy,
        updatedOn: now.getTime(),
        updatedBy: 'api',
        versionId: nextVersion,
      }
      realtimeBus.emitDataChange({
        changeType: 'UPDATED',
        typeName: typeRow.name,
        typeId: typeRow.id,
        id: recordId,
        data: updated,
        timestamp: now.getTime(),
      })
      return { status: then.status || 200, headers: baseHeaders, body: updated }
    }

    case 'deleteRecord': {
      const recordId = params.id || resolveDynamicValue(then.value, params, input.query)
      if (!recordId) {
        return { status: 400, headers: baseHeaders, body: { error: 'Missing :id path parameter for delete' } }
      }
      await db.delete(schema.typeRecords).where(eq(schema.typeRecords.id, recordId))
      realtimeBus.emitDataChange({
        changeType: 'DELETED',
        typeName: typeRow.name,
        typeId: typeRow.id,
        id: recordId,
        timestamp: Date.now(),
      })
      return { status: then.status || 200, headers: baseHeaders, body: { deleted: true, id: recordId } }
    }

    default:
      return { status: 200, headers: baseHeaders, body: { ok: true } }
  }
}

async function recordTraffic(input: DispatchInput, result: DispatchResult, durationMs: number) {
  const now = Date.now()
  const id = crypto.randomUUID()
  const event: TrafficEvent = {
    id,
    timestamp: now,
    method: input.method,
    path: `/services/${input.subPath.replace(/^\/+/, '')}`,
    mode: result.mode,
    endpointId: result.endpointId ?? null,
    matchedRule: result.matchedRule ?? null,
    proxyTarget: result.proxyTarget ?? null,
    status: result.status,
    durationMs,
    reqHeaders: input.headers,
    reqBody: input.body,
    resHeaders: result.headers,
    resBody: result.body,
  }

  realtimeBus.emitTraffic(event)

  try {
    const db = getDb()
    await db.insert(schema.trafficLogs).values({
      id,
      timestamp: new Date(now),
      method: event.method,
      path: event.path,
      mode: event.mode,
      endpointId: event.endpointId ?? null,
      matchedRule: event.matchedRule ?? null,
      proxyTarget: event.proxyTarget ?? null,
      status: event.status,
      durationMs: event.durationMs,
      reqHeadersJson: JSON.stringify(event.reqHeaders),
      reqBodyJson: event.reqBody !== undefined ? JSON.stringify(event.reqBody) : null,
      resHeadersJson: JSON.stringify(event.resHeaders),
      resBodyJson: event.resBody !== undefined ? JSON.stringify(event.resBody) : null,
    })

    // Prune to keep the most recent 1000 traffic logs
    await db.run(sql`
      DELETE FROM traffic_logs
      WHERE id NOT IN (SELECT id FROM traffic_logs ORDER BY timestamp DESC LIMIT 1000)
    `)
  } catch {
    // non-fatal logging failure
  }
}

export async function dispatchServiceRequest(input: DispatchInput): Promise<DispatchResult> {
  const startedAt = performance.now()
  const match = await matchEndpoint(input.method, input.subPath)

  let result: DispatchResult

  if (!match) {
    result = {
      status: 404,
      headers: { 'content-type': 'application/json' },
      body: { error: 'No matching JumbaLiar endpoint found', method: input.method, path: `/services/${input.subPath}` },
      mode: 'unmatched',
    }
  } else {
    const { endpoint, params } = match

    if (endpoint.mode === 'proxy') {
      result = await executeProxy(endpoint, input, params)
    } else {
      // 1. Simulated Mock Auth
      const authCheck = checkMockAuth(endpoint.mockAuth, input.headers)
      if (!authCheck.ok) {
        result = {
          status: 401,
          headers: { 'content-type': 'application/json' },
          body: { error: 'Simulated mock authentication failed' },
          mode: 'mock',
          endpointId: endpoint.id,
          matchedRule: 'mockAuth:rejected',
        }
      } else {
        // 2. Latency & Chaos simulation
        const delayMs = endpoint.latency?.delayMs || 0
        const jitterMs = endpoint.latency?.jitterMs || 0
        const totalDelay = delayMs + (jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0)
        if (totalDelay > 0) {
          await Bun.sleep(totalDelay)
        }

        const failureRate = endpoint.latency?.failureRate || 0
        if (failureRate > 0 && Math.random() * 100 < failureRate) {
          result = {
            status: endpoint.latency?.failureStatus || 500,
            headers: { 'content-type': 'application/json' },
            body: { error: 'Simulated chaos failure triggered by JumbaLiar' },
            mode: 'mock',
            endpointId: endpoint.id,
            matchedRule: `chaos:${failureRate}%`,
          }
        } else {
          // 3. Optional Valibot payload validation
          let validationFailed = false
          if (endpoint.validatePayload && endpoint.typeId && !['GET', 'DELETE'].includes(endpoint.method)) {
            const db = getDb()
            const allTypes = await db.select().from(schema.types)
            const target = allTypes.find((t) => t.id === endpoint.typeId)
            if (target) {
              const map = new Map<string, TypeFieldDef[]>()
              for (const t of allTypes) map.set(t.name, JSON.parse(t.schemaJson || '[]'))
              const check = validatePayloadWithType(input.body, JSON.parse(target.schemaJson || '[]'), map)
              if (!check.valid) {
                validationFailed = true
                result = {
                  status: 422,
                  headers: { 'content-type': 'application/json' },
                  body: { error: 'Payload validation failed (Valibot)', issues: check.issues },
                  mode: 'mock',
                  endpointId: endpoint.id,
                  matchedRule: 'valibot:invalid',
                }
              }
            }
          }

          if (!validationFailed) {
            // 4. Evaluate conditional rules top-to-bottom
            const matchedRule = endpoint.conditionals.find((rule) =>
              evaluateCondition(rule.if, {
                params,
                query: input.query,
                headers: input.headers,
                body: input.body,
                mockUser: authCheck.user,
              })
            )

            if (!matchedRule) {
              result = {
                status: 404,
                headers: { 'content-type': 'application/json' },
                body: { error: 'Endpoint matched, but no conditional rule satisfied' },
                mode: 'mock',
                endpointId: endpoint.id,
                matchedRule: null,
              }
            } else {
              const out = await executeThenAction(matchedRule.then, endpoint, input, params)
              result = {
                ...out,
                mode: 'mock',
                endpointId: endpoint.id,
                matchedRule: matchedRule.name || `${matchedRule.if.type} -> ${matchedRule.then.type}`,
              }
            }
          }
        }
      }
    }
  }

  const durationMs = Math.max(1, Math.round(performance.now() - startedAt))
  await recordTraffic(input, result!, durationMs)
  return result!
}
