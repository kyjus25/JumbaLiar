import { createError, defineHandler, getRouterParam, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

const PatchAccountSchema = v.object({
  role: v.optional(v.picklist(['admin', 'editor', 'viewer'])),
  active: v.optional(v.boolean()),
})

export default defineHandler(async (event) => {
  const admin = await requireAuth(event, ['admin'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const body = await readValidatedBody(event, PatchAccountSchema)
  if (id === admin.id && (body.active === false || (body.role && body.role !== 'admin'))) {
    throw createError({ statusCode: 400, statusMessage: 'Cannot demote or deactivate your own admin account' })
  }

  const db = getDb()
  await db
    .update(schema.users)
    .set({
      ...(body.role ? { role: body.role } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, id))

  return { ok: true }
})
