import { defineHandler, readValidatedBody } from 'nitro/h3'
import * as v from 'valibot'
import { getDb, schema } from '../../../db'
import { requireAuth } from '../../../auth'
import { EndpointInputSchema } from '../../../types/domain'
import { invalidateEndpointRouter, normalizeEndpointPath } from '../../../engine/router-cache'
import { realtimeBus } from '../../../realtime/bus'

const BulkEndpointsSchema = v.object({
  endpoints: v.pipe(v.array(EndpointInputSchema), v.minLength(1), v.maxLength(20)),
})

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const body = await readValidatedBody(event, BulkEndpointsSchema)
  const db = getDb()
  const now = new Date()
  const createdIds: string[] = []

  for (const ep of body.endpoints) {
    const id = crypto.randomUUID()
    const normalizedPath = normalizeEndpointPath(ep.path)
    await db.insert(schema.endpoints).values({
      id,
      method: ep.method,
      path: normalizedPath,
      summary: ep.summary,
      enabled: ep.enabled,
      mode: ep.mode,
      proxyAppId: ep.proxyAppId ?? null,
      proxyPathRewrite: ep.proxyPathRewrite,
      typeId: ep.typeId ?? null,
      ownerId: user.id,
      usedByAppIdsJson: JSON.stringify(ep.usedByAppIds),
      validatePayload: ep.validatePayload,
      mockAuthJson: JSON.stringify(ep.mockAuth),
      latencyJson: JSON.stringify(ep.latency),
      conditionalsJson: JSON.stringify(ep.conditionals),
      createdAt: now,
      updatedAt: now,
    })
    createdIds.push(id)
  }

  invalidateEndpointRouter()
  realtimeBus.emitUiChange({ resource: 'endpoints', action: 'created', timestamp: now.getTime() })

  return { created: createdIds.length, ids: createdIds }
})
