import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { TypeFieldSchema } from '../../../types/domain'
import { realtimeBus } from '../../../realtime/bus'

const CreateTypeSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  description: v.optional(v.string(), ''),
  fields: v.optional(v.array(TypeFieldSchema), []),
})

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const body = await readValidatedBody(event, CreateTypeSchema)
  const db = getDb()
  const now = new Date()
  const id = crypto.randomUUID()

  try {
    await db.insert(schema.types).values({
      id,
      name: body.name.trim(),
      description: body.description.trim(),
      schemaJson: JSON.stringify(body.fields),
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    })
  } catch (err: unknown) {
    throw createError({
      statusCode: 409,
      statusMessage: err instanceof Error ? err.message : 'Type name already exists',
    })
  }

  realtimeBus.emitUiChange({ resource: 'types', action: 'created', id, timestamp: now.getTime() })

  return {
    id,
    name: body.name.trim(),
    description: body.description.trim(),
    fields: body.fields,
    recordCount: 0,
    createdAt: now,
    updatedAt: now,
  }
})
