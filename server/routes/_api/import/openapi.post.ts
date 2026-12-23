import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { parseOpenApiSpec } from '../../../importer/openapi-importer'
import { generateRecordFromType } from '../../../engine/faker-seeder'
import { invalidateEndpointRouter } from '../../../engine/router-cache'
import { realtimeBus } from '../../../realtime/bus'
import type { TypeFieldDef } from '../../../types/domain'

const ImportSchema = v.object({
  spec: v.pipe(v.string(), v.minLength(2)),
  commit: v.optional(v.boolean(), false),
  seedCount: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(50)), 5),
})

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const body = await readValidatedBody(event, ImportSchema)

  let preview
  try {
    preview = parseOpenApiSpec(body.spec)
  } catch (err: unknown) {
    throw createError({
      statusCode: 400,
      statusMessage: err instanceof Error ? err.message : 'Failed to parse OpenAPI spec',
    })
  }

  if (!body.commit) {
    return { preview }
  }

  const db = getDb()
  const now = new Date()
  const typeIdByName = new Map<string, string>()
  const existingTypes = await db.select().from(schema.types)
  for (const t of existingTypes) typeIdByName.set(t.name, t.id)

  const allTypesMap = new Map<string, TypeFieldDef[]>()
  for (const t of existingTypes) allTypesMap.set(t.name, JSON.parse(t.schemaJson || '[]'))
  for (const t of preview.types) allTypesMap.set(t.name, t.fields)

  let typesCreated = 0
  let recordsSeeded = 0

  for (const impType of preview.types) {
    let typeId = typeIdByName.get(impType.name)
    if (!typeId) {
      typeId = crypto.randomUUID()
      await db.insert(schema.types).values({
        id: typeId,
        name: impType.name,
        description: impType.description,
        schemaJson: JSON.stringify(impType.fields),
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      })
      typeIdByName.set(impType.name, typeId)
      typesCreated++
    } else {
      await db
        .update(schema.types)
        .set({ schemaJson: JSON.stringify(impType.fields), updatedAt: now })
        .where(eq(schema.types.id, typeId))
    }

    if (body.seedCount > 0 && impType.fields.length > 0) {
      for (let i = 0; i < body.seedCount; i++) {
        const data = generateRecordFromType(impType.fields, allTypesMap)
        await db.insert(schema.typeRecords).values({
          id: crypto.randomUUID(),
          typeId,
          dataJson: JSON.stringify(data),
          createdAt: now,
          updatedAt: now,
        })
        recordsSeeded++
      }
    }
  }

  let endpointsCreated = 0
  for (const impEp of preview.endpoints) {
    const typeId = impEp.typeName ? typeIdByName.get(impEp.typeName) ?? null : null
    await db.insert(schema.endpoints).values({
      id: crypto.randomUUID(),
      method: impEp.method,
      path: impEp.path,
      summary: impEp.summary,
      enabled: true,
      mode: 'mock',
      proxyAppId: null,
      proxyPathRewrite: '',
      typeId,
      ownerId: user.id,
      usedByAppIdsJson: '[]',
      validatePayload: false,
      mockAuthJson: '{"type":"none"}',
      latencyJson: '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}',
      conditionalsJson: JSON.stringify(impEp.conditionals),
      createdAt: now,
      updatedAt: now,
    })
    endpointsCreated++
  }

  invalidateEndpointRouter()
  realtimeBus.emitUiChange({ resource: 'endpoints', action: 'imported', timestamp: now.getTime() })

  return {
    committed: true,
    detectedVersion: preview.detectedVersion,
    typesCreated,
    endpointsCreated,
    recordsSeeded,
  }
})
