import { createError, defineHandler, getRouterParam, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../../db'
import { requireAuth } from '../../../../auth'
import { generateRecordFromType } from '../../../../engine/faker-seeder'
import { realtimeBus } from '../../../../realtime/bus'
import type { TypeFieldDef } from '../../../../types/domain'

const SeedSchema = v.object({
  count: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)), 10),
  replace: v.optional(v.boolean(), false),
})

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const typeId = getRouterParam(event, 'id')
  if (!typeId) throw createError({ statusCode: 400, statusMessage: 'Missing type id' })

  const body = await readValidatedBody(event, SeedSchema)
  const db = getDb()

  const allTypes = await db.select().from(schema.types)
  const target = allTypes.find((t) => t.id === typeId)
  if (!target) throw createError({ statusCode: 404, statusMessage: 'Type not found' })

  const allTypesMap = new Map<string, TypeFieldDef[]>()
  for (const t of allTypes) {
    allTypesMap.set(t.name, JSON.parse(t.schemaJson || '[]'))
  }

  if (body.replace) {
    await db.delete(schema.typeRecords).where(eq(schema.typeRecords.typeId, typeId))
  }

  const fields = JSON.parse(target.schemaJson || '[]') as TypeFieldDef[]
  const now = new Date()
  const created: Array<{ id: string; data: Record<string, unknown> }> = []

  const actor = `${user.firstName} ${user.lastName}`.trim() || user.email
  for (let i = 0; i < body.count; i++) {
    const id = crypto.randomUUID()
    const versionId = crypto.randomUUID()
    const data = generateRecordFromType(fields, allTypesMap)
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
    created.push({ id, data })
    realtimeBus.emitDataChange({
      changeType: 'CREATED',
      typeName: target.name,
      typeId,
      id,
      data,
      timestamp: now.getTime(),
    })
  }

  return { seeded: created.length, records: created }
})
