import { createError, defineHandler, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { setSessionCookie, signToken, verifyPassword } from '../../../auth'

const LoginSchema = v.object({
  email: v.pipe(v.string(), v.email()),
  password: v.pipe(v.string(), v.minLength(1)),
})

export default defineHandler(async (event) => {
  const body = await readValidatedBody(event, LoginSchema)
  const db = getDb()
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, body.email.toLowerCase().trim()))
    .limit(1)

  if (!user || !user.active) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }

  const ok = await verifyPassword(body.password, user.passwordHash)
  if (!ok) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid email or password' })
  }

  const token = await signToken({ sub: user.id, role: user.role })
  setSessionCookie(event, token)

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    },
  }
})
