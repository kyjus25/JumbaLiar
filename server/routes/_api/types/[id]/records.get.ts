import { createError, defineHandler, getRouterParam } from 'nitro/h3'
import { desc, eq } from 'drizzle-orm'
import { getDb, schema } from '../../../../db'
import { requireAuth } from '../../../../auth'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing type id' })

  const db = getDb()
  const rows = await db
    .select()
    .from(schema.typeRecords)
    .where(eq(schema.typeRecords.typeId, id))
    .orderBy(desc(schema.typeRecords.createdAt))

  return rows.map((r) => ({
    id: r.id,
    typeId: r.typeId,
    data: JSON.parse(r.dataJson),
    createdOn: r.createdAt.getTime(),
    createdBy: r.createdBy,
    updatedOn: r.updatedAt.getTime(),
    updatedBy: r.updatedBy,
    versionId: r.versionId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }))
})
