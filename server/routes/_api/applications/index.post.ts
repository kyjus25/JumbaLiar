import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { realtimeBus } from '../../../realtime/bus'

const AppSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  colorHex: v.optional(v.string(), '#E85D2A'),
  baseUrl: v.optional(v.string(), ''),
  allowInsecureTls: v.optional(v.boolean(), false),
  defaultHeaders: v.optional(v.record(v.string(), v.string()), {}),
})

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'app'
}

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const body = await readValidatedBody(event, AppSchema)
  const db = getDb()
  const now = new Date()
  const id = crypto.randomUUID()
  const slug = `${slugify(body.name)}-${id.slice(0, 4)}`

  try {
    await db.insert(schema.applications).values({
      id,
      name: body.name.trim(),
      slug,
      colorHex: body.colorHex,
      baseUrl: body.baseUrl.trim().replace(/\/+$/, ''),
      allowInsecureTls: body.allowInsecureTls,
      defaultHeadersJson: JSON.stringify(body.defaultHeaders),
      createdAt: now,
      updatedAt: now,
    })
  } catch (err: unknown) {
    throw createError({ statusCode: 400, statusMessage: err instanceof Error ? err.message : 'Failed to create application' })
  }

  realtimeBus.emitUiChange({ resource: 'applications', action: 'created', id, timestamp: now.getTime() })
  return {
    id,
    name: body.name.trim(),
    slug,
    colorHex: body.colorHex,
    baseUrl: body.baseUrl.trim().replace(/\/+$/, ''),
    allowInsecureTls: body.allowInsecureTls,
    defaultHeaders: body.defaultHeaders,
    createdAt: now,
    updatedAt: now,
  }
})
