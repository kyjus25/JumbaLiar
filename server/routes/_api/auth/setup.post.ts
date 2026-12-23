import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { count } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { hashPassword, setSessionCookie, signToken } from '../../../auth'

const SetupSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  firstName: v.pipe(v.string(), v.minLength(1)),
  lastName: v.pipe(v.string(), v.minLength(1)),
  password: v.pipe(v.string(), v.minLength(8)),
})

export default defineHandler(async (event) => {
  const db = getDb()
  const [{ value }] = await db.select({ value: count() }).from(schema.users)
  if (value > 0) {
    throw createError({ statusCode: 409, statusMessage: 'JumbaLiar is already initialized' })
  }

  const body = await readValidatedBody(event, SetupSchema)
  const now = new Date()
  const id = crypto.randomUUID()
  const passwordHash = await hashPassword(body.password)

  await db.insert(schema.users).values({
    id,
    email: body.email.toLowerCase().trim(),
    firstName: body.firstName.trim(),
    lastName: body.lastName.trim(),
    passwordHash,
    role: 'admin',
    active: true,
    createdAt: now,
    updatedAt: now,
  })

  const token = await signToken({ sub: id, role: 'admin' })
  setSessionCookie(event, token)

  return {
    token,
    user: {
      id,
      email: body.email.toLowerCase().trim(),
      firstName: body.firstName.trim(),
      lastName: body.lastName.trim(),
      role: 'admin' as const,
    },
  }
})
