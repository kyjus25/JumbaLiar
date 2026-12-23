import { defineHandler } from 'nitro/h3'
import { requireAuth } from '../../../auth'
import { getRegistrationMode } from '../../../db/settings'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const registrationMode = await getRegistrationMode()
  return { registrationMode }
})
