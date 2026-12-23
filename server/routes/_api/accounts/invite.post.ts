import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'

const InviteSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  role: v.picklist(['admin', 'editor', 'viewer']),
})

export default defineHandler(async (event) => {
  const admin = await requireAuth(event, ['admin'])
  const body = await readValidatedBody(event, InviteSchema)
  const db = getDb()

  const email = body.email.toLowerCase().trim()
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1)
  if (existing) {
    throw createError({ statusCode: 409, statusMessage: 'User with this email already exists' })
  }

  const now = new Date()
  const id = crypto.randomUUID()
  const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 7) // 7 days

  await db.insert(schema.invites).values({
    id,
    email,
    role: body.role,
    token,
    expiresAt,
    createdBy: admin.id,
    createdAt: now,
  })

  return { id, email, role: body.role, token, expiresAt }
})
