import { defineHandler } from 'nitro/h3'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const db = getDb()
  const [applications, types, endpoints] = await Promise.all([
    db.select().from(schema.applications),
    db.select().from(schema.types),
    db.select().from(schema.endpoints),
  ])

  return {
    exportedAt: new Date().toISOString(),
    version: '2.0.0',
    applications: applications.map((a) => ({
      ...a,
      defaultHeaders: JSON.parse(a.defaultHeadersJson || '{}'),
    })),
    types: types.map((t) => ({
      ...t,
      fields: JSON.parse(t.schemaJson || '[]'),
    })),
    endpoints: endpoints.map((e) => ({
      ...e,
      usedByAppIds: JSON.parse(e.usedByAppIdsJson || '[]'),
      mockAuth: JSON.parse(e.mockAuthJson || '{"type":"none"}'),
      latency: JSON.parse(e.latencyJson || '{}'),
      conditionals: JSON.parse(e.conditionalsJson || '[]'),
    })),
  }
})
