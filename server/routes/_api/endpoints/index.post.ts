import { defineHandler, readValidatedBody } from 'nitro/h3'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { EndpointInputSchema } from '../../../types/domain'
import { invalidateEndpointRouter, normalizeEndpointPath } from '../../../engine/router-cache'
import { realtimeBus } from '../../../realtime/bus'

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const body = await readValidatedBody(event, EndpointInputSchema)
  const db = getDb()
  const now = new Date()
  const id = crypto.randomUUID()
  const normalizedPath = normalizeEndpointPath(body.path)

  await db.insert(schema.endpoints).values({
    id,
    method: body.method,
    path: normalizedPath,
    summary: body.summary,
    enabled: body.enabled,
    mode: body.mode,
    proxyAppId: body.proxyAppId ?? null,
    proxyPathRewrite: body.proxyPathRewrite,
    typeId: body.typeId ?? null,
    ownerId: user.id,
    usedByAppIdsJson: JSON.stringify(body.usedByAppIds),
    validatePayload: body.validatePayload,
    mockAuthJson: JSON.stringify(body.mockAuth),
    latencyJson: JSON.stringify(body.latency),
    conditionalsJson: JSON.stringify(body.conditionals),
    createdAt: now,
    updatedAt: now,
  })

  invalidateEndpointRouter()
  realtimeBus.emitUiChange({ resource: 'endpoints', action: 'created', id, timestamp: now.getTime() })

  return {
    id,
    ...body,
    path: normalizedPath,
    ownerId: user.id,
    createdAt: now,
    updatedAt: now,
  }
})
