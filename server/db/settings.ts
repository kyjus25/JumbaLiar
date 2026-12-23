import { eq } from 'drizzle-orm'
import { getDb, schema } from './index'

export type RegistrationMode = 'closed' | 'invite_only' | 'open'

const REG_MODE_KEY = 'registration_mode'

export async function getRegistrationMode(): Promise<RegistrationMode> {
  const db = getDb()
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, REG_MODE_KEY)).limit(1)
  if (row?.value === 'closed' || row?.value === 'invite_only' || row?.value === 'open') {
    return row.value
  }
  return 'invite_only'
}

export async function setRegistrationMode(mode: RegistrationMode): Promise<RegistrationMode> {
  const db = getDb()
  const now = new Date()
  await db
    .insert(schema.settings)
    .values({ key: REG_MODE_KEY, value: mode, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value: mode, updatedAt: now },
    })
  return mode
}
