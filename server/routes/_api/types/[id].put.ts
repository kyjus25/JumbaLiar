import { createError, defineHandler, getRouterParam, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { TypeFieldSchema } from '../../../types/domain'
import { realtimeBus } from '../../../realtime/bus'

const UpdateTypeSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  description: v.optional(v.string(), ''),
  fields: v.array(TypeFieldSchema),
})

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const body = await readValidatedBody(event, UpdateTypeSchema)
  const db = getDb()

  await db
    .update(schema.types)
    .set({
      name: body.name.trim(),
      description: body.description.trim(),
      schemaJson: JSON.stringify(body.fields),
      updatedAt: new Date(),
    })
    .where(eq(schema.types.id, id))

  realtimeBus.emitUiChange({ resource: 'types', action: 'updated', id, timestamp: Date.now() })
  return { ok: true, id }
})
