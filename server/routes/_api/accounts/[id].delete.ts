import { createError, defineHandler, getRouterParam } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  const admin = await requireAuth(event, ['admin'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })
  if (id === admin.id) {
    throw createError({ statusCode: 400, statusMessage: 'Cannot delete your own account' })
  }

  const db = getDb()
  await db.delete(schema.users).where(eq(schema.users.id, id))
  return { ok: true }
})
