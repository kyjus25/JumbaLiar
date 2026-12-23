import YAML from 'yaml'
import type { ConditionalRule, FieldType, HttpMethod, TypeFieldDef } from '../types/domain'
import { normalizeEndpointPath } from '../engine/router-cache'

export interface ImportedType {
  name: string
  description: string
  fields: TypeFieldDef[]
}

export interface ImportedEndpoint {
  method: HttpMethod
  path: string
  summary: string
  typeName: string | null
  conditionals: ConditionalRule[]
}

export interface OpenApiImportPreview {
  detectedVersion: 'v1' | 'v2' | 'v3'
  title: string
  version: string
  types: ImportedType[]
  endpoints: ImportedEndpoint[]
  warnings: string[]
}

function mapSchemaType(prop: Record<string, unknown>): { type: FieldType; itemType?: FieldType; refType?: string; enumValues?: string[] } {
  const ref = (prop.$ref || prop.ref) as string | undefined
  if (typeof ref === 'string') {
    const name = ref.split('/').pop() || 'Object'
    return { type: 'ref', refType: name }
  }

  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    return { type: 'enum', enumValues: prop.enum.map(String) }
  }

  const rawType = Array.isArray(prop.type) ? prop.type.find((t) => t !== 'null') : prop.type
  const format = typeof prop.format === 'string' ? prop.format : ''

  if (rawType === 'array') {
    const items = (prop.items || {}) as Record<string, unknown>
    const mapped = mapSchemaType(items)
    return { type: 'array', itemType: mapped.type, refType: mapped.refType, enumValues: mapped.enumValues }
  }

  if (rawType === 'integer' || rawType === 'number' || rawType === 'float' || rawType === 'double') {
    return { type: 'number' }
  }
  if (rawType === 'boolean') return { type: 'boolean' }
  if (rawType === 'object') return { type: 'object' }

  if (rawType === 'string' || !rawType) {
    if (format === 'date-time' || format === 'date') return { type: 'date' }
    if (format === 'uuid') return { type: 'uuid' }
    if (format === 'email') return { type: 'email' }
    if (format === 'uri' || format === 'url') return { type: 'url' }
    return { type: 'string' }
  }

  // Swagger 1.2 allows custom model names directly in `type`
  if (typeof rawType === 'string' && /^[A-Z]/.test(rawType)) {
    return { type: 'ref', refType: rawType }
  }

  return { type: 'string' }
}

function schemaObjectToFields(schemaObj: Record<string, unknown>): TypeFieldDef[] {
  const props = (schemaObj.properties || {}) as Record<string, Record<string, unknown>>
  const requiredSet = new Set(Array.isArray(schemaObj.required) ? (schemaObj.required as string[]) : [])
  const fields: TypeFieldDef[] = []

  const audited = new Set(['id', 'createdOn', 'createdBy', 'updatedOn', 'updatedBy', 'versionId', 'createdAt', 'updatedAt'])
  for (const [name, prop] of Object.entries(props)) {
    if (!prop || typeof prop !== 'object') continue
    if (audited.has(name)) continue
    const mapped = mapSchemaType(prop)
    const field: TypeFieldDef = {
      name,
      type: mapped.type,
      required: requiredSet.size > 0 ? requiredSet.has(name) : prop.required !== false,
      nullable: prop.nullable === true || (Array.isArray(prop.type) && prop.type.includes('null')),
      ...(mapped.itemType ? { itemType: mapped.itemType } : {}),
      ...(mapped.refType ? { refType: mapped.refType } : {}),
      ...(mapped.enumValues ? { enumValues: mapped.enumValues } : {}),
    }
    if (field.type === 'object' && prop.properties) {
      field.properties = schemaObjectToFields(prop)
    }
    fields.push(field)
  }

  return fields
}

function defaultRuleForMethod(method: HttpMethod, path: string, hasType: boolean): ConditionalRule {
  const hasIdParam = path.includes(':id') || /:[a-zA-Z0-9_]+$/.test(path)
  const id = crypto.randomUUID()

  if (!hasType) {
    return {
      id,
      name: 'Default static response',
      if: { type: '*' },
      then: { type: 'returnStaticJson', status: 200, body: JSON.stringify({ ok: true, path }, null, 2) },
    }
  }

  switch (method) {
    case 'GET':
      if (hasIdParam) {
        return {
          id,
          name: 'Get record by ID',
          if: { type: '*' },
          then: { type: 'returnRecordByKey', key: 'id', operator: 'eq', value: ':id', status: 200 },
        }
      }
      return {
        id,
        name: 'Return all records',
        if: { type: '*' },
        then: { type: 'returnAllRecords', status: 200 },
      }
    case 'POST':
      return {
        id,
        name: 'Create record',
        if: { type: '*' },
        then: { type: 'createRecord', status: 201 },
      }
    case 'PUT':
    case 'PATCH':
      return {
        id,
        name: 'Update record',
        if: { type: '*' },
        then: { type: 'updateRecord', value: ':id', status: 200 },
      }
    case 'DELETE':
      return {
        id,
        name: 'Delete record',
        if: { type: '*' },
        then: { type: 'deleteRecord', value: ':id', status: 200 },
      }
  }
}

function extractRefTypeName(obj: unknown): string | null {
  if (!obj || typeof obj !== 'object') return null
  const rec = obj as Record<string, unknown>
  if (typeof rec.$ref === 'string') return rec.$ref.split('/').pop() || null
  if (rec.items && typeof rec.items === 'object') {
    const inner = extractRefTypeName(rec.items)
    if (inner) return inner
  }
  if (rec.schema) return extractRefTypeName(rec.schema)
  if (rec.content && typeof rec.content === 'object') {
    const jsonContent = (rec.content as Record<string, unknown>)['application/json']
    if (jsonContent) return extractRefTypeName(jsonContent)
  }
  return null
}

export function parseOpenApiSpec(rawInput: string): OpenApiImportPreview {
  let doc: Record<string, unknown>
  const trimmed = rawInput.trim()
  try {
    doc = trimmed.startsWith('{') ? JSON.parse(trimmed) : YAML.parse(trimmed)
  } catch (err: unknown) {
    throw new Error(`Could not parse JSON or YAML: ${err instanceof Error ? err.message : String(err)}`)
  }

  if (!doc || typeof doc !== 'object') {
    throw new Error('Specification must be a JSON or YAML object')
  }

  const warnings: string[] = []
  const types: ImportedType[] = []
  const endpoints: ImportedEndpoint[] = []
  const supportedMethods = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

  // 1. Swagger 1.2 (OpenAPI v1)
  if (typeof doc.swaggerVersion === 'string' && doc.swaggerVersion.startsWith('1.')) {
    const models = (doc.models || {}) as Record<string, Record<string, unknown>>
    for (const [name, model] of Object.entries(models)) {
      types.push({
        name,
        description: String(model.description || ''),
        fields: schemaObjectToFields(model),
      })
    }

    const typeNames = new Set(types.map((t) => t.name))
    const apis = Array.isArray(doc.apis) ? (doc.apis as Array<Record<string, unknown>>) : []
    for (const api of apis) {
      const apiPath = normalizeEndpointPath(String(api.path || '/'))
      const operations = Array.isArray(api.operations) ? (api.operations as Array<Record<string, unknown>>) : []
      for (const op of operations) {
        const method = String(op.method || op.httpMethod || 'GET').toUpperCase() as HttpMethod
        if (!supportedMethods.has(method)) continue
        const rawReturn = String(op.type || op.responseClass || '')
        const typeName = typeNames.has(rawReturn) ? rawReturn : null
        endpoints.push({
          method,
          path: apiPath,
          summary: String(op.summary || op.nickname || `${method} ${apiPath}`),
          typeName,
          conditionals: [defaultRuleForMethod(method, apiPath, Boolean(typeName))],
        })
      }
    }

    return {
      detectedVersion: 'v1',
      title: String((doc.info as Record<string, unknown>)?.title || doc.resourcePath || 'Swagger 1.2 Spec'),
      version: String(doc.apiVersion || doc.swaggerVersion),
      types,
      endpoints,
      warnings,
    }
  }

  // 2. Swagger 2.0 (OpenAPI v2)
  if (typeof doc.swagger === 'string' && doc.swagger.startsWith('2.')) {
    const definitions = (doc.definitions || {}) as Record<string, Record<string, unknown>>
    for (const [name, def] of Object.entries(definitions)) {
      types.push({
        name,
        description: String(def.description || ''),
        fields: schemaObjectToFields(def),
      })
    }

    const typeNames = new Set(types.map((t) => t.name))
    const paths = (doc.paths || {}) as Record<string, Record<string, Record<string, unknown>>>
    for (const [rawPath, pathItem] of Object.entries(paths)) {
      if (!pathItem || typeof pathItem !== 'object') continue
      const normPath = normalizeEndpointPath(rawPath)
      for (const [m, op] of Object.entries(pathItem)) {
        const method = m.toUpperCase() as HttpMethod
        if (!supportedMethods.has(method) || !op || typeof op !== 'object') continue

        const responses = (op.responses || {}) as Record<string, unknown>
        let refType = extractRefTypeName(responses['200'] || responses['201'])
        if (!refType && Array.isArray(op.parameters)) {
          const bodyParam = (op.parameters as Array<Record<string, unknown>>).find((p) => p.in === 'body')
          refType = extractRefTypeName(bodyParam)
        }
        const typeName = refType && typeNames.has(refType) ? refType : null

        endpoints.push({
          method,
          path: normPath,
          summary: String(op.summary || op.operationId || `${method} ${normPath}`),
          typeName,
          conditionals: [defaultRuleForMethod(method, normPath, Boolean(typeName))],
        })
      }
    }

    const info = (doc.info || {}) as Record<string, unknown>
    return {
      detectedVersion: 'v2',
      title: String(info.title || 'Swagger 2.0 Spec'),
      version: String(info.version || '2.0'),
      types,
      endpoints,
      warnings,
    }
  }

  // 3. OpenAPI 3.0 / 3.1 (OpenAPI v3)
  if (typeof doc.openapi === 'string' && doc.openapi.startsWith('3.')) {
    const components = (doc.components || {}) as Record<string, unknown>
    const schemas = (components.schemas || {}) as Record<string, Record<string, unknown>>
    for (const [name, schemaObj] of Object.entries(schemas)) {
      if (!schemaObj || typeof schemaObj !== 'object') continue
      types.push({
        name,
        description: String(schemaObj.description || ''),
        fields: schemaObjectToFields(schemaObj),
      })
    }

    const typeNames = new Set(types.map((t) => t.name))
    const paths = (doc.paths || {}) as Record<string, Record<string, Record<string, unknown>>>
    for (const [rawPath, pathItem] of Object.entries(paths)) {
      if (!pathItem || typeof pathItem !== 'object') continue
      const normPath = normalizeEndpointPath(rawPath)
      for (const [m, op] of Object.entries(pathItem)) {
        const method = m.toUpperCase() as HttpMethod
        if (!supportedMethods.has(method) || !op || typeof op !== 'object') continue

        const responses = (op.responses || {}) as Record<string, unknown>
        let refType =
          extractRefTypeName(responses['200']) ||
          extractRefTypeName(responses['201']) ||
          extractRefTypeName(op.requestBody)

        const typeName = refType && typeNames.has(refType) ? refType : null

        endpoints.push({
          method,
          path: normPath,
          summary: String(op.summary || op.operationId || `${method} ${normPath}`),
          typeName,
          conditionals: [defaultRuleForMethod(method, normPath, Boolean(typeName))],
        })
      }
    }

    const info = (doc.info || {}) as Record<string, unknown>
    return {
      detectedVersion: 'v3',
      title: String(info.title || 'OpenAPI 3 Spec'),
      version: String(info.version || doc.openapi),
      types,
      endpoints,
      warnings,
    }
  }

  throw new Error('Unrecognized specification format. Expected Swagger 1.2 (v1), Swagger 2.0 (v2), or OpenAPI 3.x (v3).')
}
