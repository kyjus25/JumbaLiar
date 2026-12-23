import { defineHandler } from 'nitro/h3'
import { count } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { getSessionUser } from '../../../auth'

export default defineHandler(async (event) => {
  const db = getDb()
  const [{ value }] = await db.select({ value: count() }).from(schema.users)
  const user = await getSessionUser(event)
  return {
    initialized: value > 0,
    user,
  }
})
