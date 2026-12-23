import { createError, defineHandler, getRouterParam, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

const AppSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  colorHex: v.optional(v.string(), '#E85D2A'),
  baseUrl: v.optional(v.string(), ''),
  allowInsecureTls: v.optional(v.boolean(), false),
  defaultHeaders: v.optional(v.record(v.string(), v.string()), {}),
})

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const body = await readValidatedBody(event, AppSchema)
  const db = getDb()
  const now = new Date()

  await db
    .update(schema.applications)
    .set({
      name: body.name.trim(),
      colorHex: body.colorHex,
      baseUrl: body.baseUrl.trim().replace(/\/+$/, ''),
      allowInsecureTls: body.allowInsecureTls,
      defaultHeadersJson: JSON.stringify(body.defaultHeaders),
      updatedAt: now,
    })
    .where(eq(schema.applications.id, id))

  return { ok: true, id }
})
