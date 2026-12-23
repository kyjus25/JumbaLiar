import { createError, defineHandler, getRouterParam, readBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../../../../db'
import { requireAuth } from '../../../../auth'
import { realtimeBus } from '../../../../realtime/bus'

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const typeId = getRouterParam(event, 'id')
  if (!typeId) throw createError({ statusCode: 400, statusMessage: 'Missing type id' })

  const db = getDb()
  const [typeRow] = await db.select().from(schema.types).where(eq(schema.types.id, typeId)).limit(1)
  if (!typeRow) throw createError({ statusCode: 404, statusMessage: 'Type not found' })

  const body = await readBody(event)
  const data = typeof body === 'object' && body !== null ? body : {}
  const now = new Date()
  const id = crypto.randomUUID()

  const actor = `${user.firstName} ${user.lastName}`.trim() || user.email
  const versionId = crypto.randomUUID()
  await db.insert(schema.typeRecords).values({
    id,
    typeId,
    dataJson: JSON.stringify(data),
    createdBy: actor,
    updatedBy: actor,
    versionId,
    createdAt: now,
    updatedAt: now,
  })

  realtimeBus.emitDataChange({
    changeType: 'CREATED',
    typeName: typeRow.name,
    typeId,
    id,
    data,
    timestamp: now.getTime(),
  })

  return { id, typeId, data, createdAt: now, updatedAt: now }
})
