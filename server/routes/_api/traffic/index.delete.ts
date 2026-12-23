import { defineHandler } from 'nitro/h3'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const db = getDb()
  await db.delete(schema.trafficLogs)
  return { ok: true }
})
