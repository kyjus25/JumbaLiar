import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { getRegistrationMode } from '../../../db/settings'
import { hashPassword, setSessionCookie, signToken } from '../../../auth'

const AcceptInviteSchema = v.object({
  token: v.pipe(v.string(), v.minLength(8)),
  firstName: v.pipe(v.string(), v.minLength(1)),
  lastName: v.pipe(v.string(), v.minLength(1)),
  password: v.pipe(v.string(), v.minLength(8)),
})

export default defineHandler(async (event) => {
  const mode = await getRegistrationMode()
  if (mode === 'closed') {
    throw createError({ statusCode: 403, statusMessage: 'Registration is disabled by the workspace administrator' })
  }
  const body = await readValidatedBody(event, AcceptInviteSchema)
  const db = getDb()

  const [invite] = await db
    .select()
    .from(schema.invites)
    .where(eq(schema.invites.token, body.token.trim()))
    .limit(1)

  if (!invite || invite.usedAt || invite.expiresAt.getTime() < Date.now()) {
    throw createError({ statusCode: 400, statusMessage: 'Invite token is invalid or expired' })
  }

  const [existing] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, invite.email.toLowerCase()))
    .limit(1)

  if (existing) {
    throw createError({ statusCode: 409, statusMessage: 'An account with this email already exists' })
  }

  const now = new Date()
  const id = crypto.randomUUID()
  const passwordHash = await hashPassword(body.password)

  await db.insert(schema.users).values({
    id,
    email: invite.email.toLowerCase(),
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    passwordHash,
    role: invite.role,
    active: true,
    createdAt: now,
    updatedAt: now,
  })

  await db
    .update(schema.invites)
    .set({ usedAt: now })
    .where(eq(schema.invites.id, invite.id))

  const jwt = await signToken({ sub: id, role: invite.role })
  setSessionCookie(event, jwt)

  return {
    token: jwt,
    user: {
      id,
      email: invite.email.toLowerCase(),
      firstName: body.firstName.trim(),
      lastName: body.lastName.trim(),
      role: invite.role,
    },
  }
})
