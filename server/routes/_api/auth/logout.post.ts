import { defineHandler } from 'nitro/h3'
import { clearSessionCookie } from '../../../auth'

export default defineHandler((event) => {
  clearSessionCookie(event)
  return { ok: true }
})
