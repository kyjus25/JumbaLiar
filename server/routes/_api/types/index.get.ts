import { defineHandler } from 'nitro/h3'
import { desc, sql } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import type { TypeFieldDef } from '../../../types/domain'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const db = getDb()
  const rows = await db.select().from(schema.types).orderBy(desc(schema.types.createdAt))
  const counts = await db
    .select({
      typeId: schema.typeRecords.typeId,
      count: sql<number>`count(*)`,
    })
    .from(schema.typeRecords)
    .groupBy(schema.typeRecords.typeId)

  const countMap = new Map(counts.map((c) => [c.typeId, Number(c.count)]))

  return rows.map((r) => ({
    ...r,
    fields: JSON.parse(r.schemaJson || '[]') as TypeFieldDef[],
    recordCount: countMap.get(r.id) ?? 0,
  }))
})
