import { getDb, schema } from '../db'
import { compileTypeToJsonSchema } from './schema-compiler'
import type { ConditionalRule, MockAuthConfig, TypeFieldDef } from '../types/domain'

export async function generateOpenApiDocument(serverUrl = '') {
  const db = getDb()
  const [allTypes, allEndpoints, allApps, allUsers] = await Promise.all([
    db.select().from(schema.types),
    db.select().from(schema.endpoints),
    db.select().from(schema.applications),
    db.select().from(schema.users),
  ])

  const typeById = new Map(allTypes.map((t) => [t.id, t]))
  const appById = new Map(allApps.map((a) => [a.id, a]))
  const userById = new Map(allUsers.map((u) => [u.id, u]))

  const schemas: Record<string, unknown> = {}
  const tags: Array<{ name: string; description: string }> = []

  for (const t of allTypes) {
    const fields = JSON.parse(t.schemaJson || '[]') as TypeFieldDef[]
    schemas[t.name] = compileTypeToJsonSchema(fields, true)
    tags.push({
      name: t.name,
      description: t.description || `Mock endpoints using the ${t.name} type.`,
    })
  }

  const paths: Record<string, Record<string, unknown>> = {}

  for (const ep of allEndpoints) {
    if (!ep.enabled) continue
    const openApiPath = '/services' + ep.path.replace(/:([a-zA-Z0-9_]+)/g, '{$1}')
    const method = ep.method.toLowerCase()

    const pathParams = [...ep.path.matchAll(/:([a-zA-Z0-9_]+)/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }))

    const linkedType = ep.typeId ? typeById.get(ep.typeId) : undefined
    const owner = ep.ownerId ? userById.get(ep.ownerId) : undefined
    const usedByIds = JSON.parse(ep.usedByAppIdsJson || '[]') as string[]
    const usedByNames = usedByIds.map((id) => appById.get(id)?.name).filter(Boolean)
    const proxyApp = ep.proxyAppId ? appById.get(ep.proxyAppId) : undefined
    const mockAuth = JSON.parse(ep.mockAuthJson || '{"type":"none"}') as MockAuthConfig
    const conditionals = JSON.parse(ep.conditionalsJson || '[]') as ConditionalRule[]

    const descriptionParts: string[] = []
    if (ep.mode === 'proxy') {
      descriptionParts.push(`**Proxy Mode** → forwards to \`${proxyApp?.name || 'Upstream'}\` (${proxyApp?.baseUrl || 'unconfigured'})`)
    } else {
      descriptionParts.push(`**Mock Mode** (${conditionals.length} rule${conditionals.length === 1 ? '' : 's'})`)
    }
    if (owner) descriptionParts.push(`Owner: ${owner.firstName} ${owner.lastName}`)
    if (usedByNames.length > 0) descriptionParts.push(`Used by: ${usedByNames.join(', ')}`)

    const operation: Record<string, unknown> = {
      tags: [linkedType ? linkedType.name : ep.mode === 'proxy' ? 'Proxy' : 'General'],
      summary: ep.summary || `${ep.method} ${openApiPath}`,
      description: descriptionParts.join('\n\n'),
      parameters: pathParams,
      responses: {
        '200': {
          description: 'Success',
          ...(linkedType
            ? {
                content: {
                  'application/json': {
                    schema:
                      conditionals[0]?.then?.type === 'returnAllRecords' ||
                      conditionals[0]?.then?.type === 'returnRecordsByQuery'
                        ? { type: 'array', items: { $ref: `#/components/schemas/${linkedType.name}` } }
                        : { $ref: `#/components/schemas/${linkedType.name}` },
                  },
                },
              }
            : {}),
        },
      },
    }

    if (['post', 'put', 'patch'].includes(method) && linkedType) {
      operation.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: { $ref: `#/components/schemas/${linkedType.name}` },
          },
        },
      }
    }

    if (mockAuth.type === 'bearer') {
      operation.security = [{ BearerAuth: [] }]
    } else if (mockAuth.type === 'apiKey') {
      operation.security = [{ ApiKeyAuth: [] }]
    }

    if (!paths[openApiPath]) paths[openApiPath] = {}
    paths[openApiPath][method] = operation
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'JumbaLiar Mock & Proxy API',
      version: '2.0.0',
      description: 'Live OpenAPI 3.1 specification generated dynamically from your JumbaLiar Types & Endpoints.',
    },
    ...(serverUrl ? { servers: [{ url: serverUrl }] } : {}),
    tags,
    paths,
    components: {
      schemas,
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
      },
    },
  }
}
