import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { getRegistrationMode } from '../../../db/settings'
import { hashPassword, setSessionCookie, signToken } from '../../../auth'
import { realtimeBus } from '../../../realtime/bus'

const RegisterSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  firstName: v.pipe(v.string(), v.minLength(1)),
  lastName: v.pipe(v.string(), v.minLength(1)),
  password: v.pipe(v.string(), v.minLength(8)),
})

export default defineHandler(async (event) => {
  const mode = await getRegistrationMode()
  if (mode !== 'open') {
    throw createError({
      statusCode: 403,
      statusMessage:
        mode === 'closed'
          ? 'Registration is disabled by the workspace administrator'
          : 'This workspace is invite-only',
    })
  }

  const body = await readValidatedBody(event, RegisterSchema)
  const db = getDb()
  const email = body.email.toLowerCase().trim()

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1)
  if (existing) {
    throw createError({ statusCode: 409, statusMessage: 'An account with this email already exists' })
  }

  const now = new Date()
  const id = crypto.randomUUID()
  const passwordHash = await hashPassword(body.password)

  await db.insert(schema.users).values({
    id,
    email,
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    passwordHash,
    role: 'editor',
    active: true,
    createdAt: now,
    updatedAt: now,
  })

  realtimeBus.emitUiChange({ resource: 'accounts', action: 'created', id, timestamp: now.getTime() })

  const token = await signToken({ sub: id, role: 'editor' })
  setSessionCookie(event, token)

  return {
    token,
    user: {
      id,
      email,
      firstName: body.firstName.trim(),
      lastName: body.lastName.trim(),
      role: 'editor' as const,
    },
  }
})
