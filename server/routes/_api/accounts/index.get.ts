import { defineHandler } from 'nitro/h3'
import { desc, isNull } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

export default defineHandler(async (event) => {
  const user = await requireAuth(event)
  const db = getDb()

  const accounts = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      role: schema.users.role,
      active: schema.users.active,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .orderBy(desc(schema.users.createdAt))

  const pendingInvites =
    user.role === 'admin'
      ? await db
          .select()
          .from(schema.invites)
          .where(isNull(schema.invites.usedAt))
          .orderBy(desc(schema.invites.createdAt))
      : []

  return { accounts, invites: pendingInvites }
})
