import { createError, defineHandler, getRouterParam, readValidatedBody } from 'nitro/h3'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { EndpointInputSchema } from '../../../types/domain'
import { invalidateEndpointRouter, normalizeEndpointPath } from '../../../engine/router-cache'
import { realtimeBus } from '../../../realtime/bus'

export default defineHandler(async (event) => {
  await requireAuth(event, ['admin', 'editor'])
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing id' })

  const body = await readValidatedBody(event, EndpointInputSchema)
  const db = getDb()
  const normalizedPath = normalizeEndpointPath(body.path)

  await db
    .update(schema.endpoints)
    .set({
      method: body.method,
      path: normalizedPath,
      summary: body.summary,
      enabled: body.enabled,
      mode: body.mode,
      proxyAppId: body.proxyAppId ?? null,
      proxyPathRewrite: body.proxyPathRewrite,
      typeId: body.typeId ?? null,
      usedByAppIdsJson: JSON.stringify(body.usedByAppIds),
      validatePayload: body.validatePayload,
      mockAuthJson: JSON.stringify(body.mockAuth),
      latencyJson: JSON.stringify(body.latency),
      conditionalsJson: JSON.stringify(body.conditionals),
      updatedAt: new Date(),
    })
    .where(eq(schema.endpoints.id, id))

  invalidateEndpointRouter()
  realtimeBus.emitUiChange({ resource: 'endpoints', action: 'updated', id, timestamp: Date.now() })
  return { ok: true, id, path: normalizedPath }
})
