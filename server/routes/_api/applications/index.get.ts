import { defineHandler } from 'nitro/h3'
import { desc } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const db = getDb()
  const rows = await db.select().from(schema.applications).orderBy(desc(schema.applications.createdAt))
  return rows.map((r) => ({
    ...r,
    defaultHeaders: JSON.parse(r.defaultHeadersJson || '{}'),
  }))
})
