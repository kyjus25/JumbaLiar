import { defineHandler } from 'nitro/h3'
import { desc } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const db = getDb()
  const rows = await db.select().from(schema.endpoints).orderBy(desc(schema.endpoints.createdAt))
  return rows.map((r) => ({
    ...r,
    usedByAppIds: JSON.parse(r.usedByAppIdsJson || '[]'),
    mockAuth: JSON.parse(r.mockAuthJson || '{"type":"none"}'),
    latency: JSON.parse(r.latencyJson || '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}'),
    conditionals: JSON.parse(r.conditionalsJson || '[]'),
  }))
})
