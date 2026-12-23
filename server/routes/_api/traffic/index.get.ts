import { defineHandler, getQuery } from 'nitro/h3'
import { desc } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const query = getQuery(event) as { limit?: string }
  const limit = Math.min(200, Math.max(1, Number.parseInt(query.limit || '100', 10) || 100))

  const db = getDb()
  const rows = await db
    .select()
    .from(schema.trafficLogs)
    .orderBy(desc(schema.trafficLogs.timestamp))
    .limit(limit)

  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp.getTime(),
    method: r.method,
    path: r.path,
    mode: r.mode,
    endpointId: r.endpointId,
    matchedRule: r.matchedRule,
    proxyTarget: r.proxyTarget,
    status: r.status,
    durationMs: r.durationMs,
    reqHeaders: JSON.parse(r.reqHeadersJson || '{}'),
    reqBody: r.reqBodyJson ? JSON.parse(r.reqBodyJson) : undefined,
    resHeaders: JSON.parse(r.resHeadersJson || '{}'),
    resBody: r.resBodyJson ? JSON.parse(r.resBodyJson) : undefined,
  }))
})
