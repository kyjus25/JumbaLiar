import { defineHandler, readValidatedBody } from 'nitro/h3'
import * as v from 'valibot'
import { requireAuth } from '../../../auth'
import { setRegistrationMode } from '../../../db/settings'

const PatchSettingsSchema = v.object({
  registrationMode: v.picklist(['closed', 'invite_only', 'open']),
})

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin'])
  const body = await readValidatedBody(event, PatchSettingsSchema)
  const registrationMode = await setRegistrationMode(body.registrationMode)
  return { registrationMode }
})
