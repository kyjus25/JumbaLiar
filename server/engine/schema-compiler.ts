import * as v from 'valibot'
import type { TypeFieldDef } from '../types/domain'

function buildValibotField(
  field: TypeFieldDef,
  allTypesMap: Map<string, TypeFieldDef[]>,
  depth = 0
): v.GenericSchema {
  if (depth > 8) return v.unknown()

  let base: v.GenericSchema
  switch (field.type) {
    case 'string':
      base = v.string()
      break
    case 'number':
      base = v.number()
      break
    case 'boolean':
      base = v.boolean()
      break
    case 'date':
      base = v.pipe(v.string(), v.minLength(1))
      break
    case 'epochMs':
      base = v.pipe(v.number(), v.integer(), v.minValue(0))
      break
    case 'uuid':
      base = v.pipe(v.string(), v.uuid())
      break
    case 'email':
      base = v.pipe(v.string(), v.email())
      break
    case 'url':
      base = v.pipe(v.string(), v.url())
      break
    case 'enum':
      base =
        field.enumValues && field.enumValues.length > 0
          ? v.picklist(field.enumValues as [string, ...string[]])
          : v.string()
      break
    case 'object':
      base =
        field.properties && field.properties.length > 0
          ? compileTypeToValibot(field.properties, allTypesMap, depth + 1)
          : v.record(v.string(), v.unknown())
      break
    case 'array': {
      const itemField: TypeFieldDef = {
        name: 'item',
        type: field.itemType || 'string',
        refType: field.refType,
        enumValues: field.enumValues,
        properties: field.properties,
      }
      base = v.array(buildValibotField(itemField, allTypesMap, depth + 1))
      break
    }
    case 'ref': {
      const target = field.refType ? allTypesMap.get(field.refType) : undefined
      base = target ? compileTypeToValibot(target, allTypesMap, depth + 1) : v.record(v.string(), v.unknown())
      break
    }
    default:
      base = v.unknown()
  }

  if (field.nullable) {
    base = v.nullable(base)
  }
  if (field.required === false) {
    base = v.optional(base)
  }
  return base
}

export function compileTypeToValibot(
  fields: TypeFieldDef[],
  allTypesMap: Map<string, TypeFieldDef[]> = new Map(),
  depth = 0
): v.GenericSchema {
  const entries: Record<string, v.GenericSchema> = {}
  for (const field of fields) {
    entries[field.name] = buildValibotField(field, allTypesMap, depth)
  }
  return v.looseObject(entries)
}

export function validatePayloadWithType(
  payload: unknown,
  fields: TypeFieldDef[],
  allTypesMap: Map<string, TypeFieldDef[]> = new Map()
): { valid: true; output: unknown } | { valid: false; issues: Array<{ path: string; message: string }> } {
  const schema = compileTypeToValibot(fields, allTypesMap)
  const result = v.safeParse(schema, payload)
  if (result.success) {
    return { valid: true, output: result.output }
  }
  return {
    valid: false,
    issues: result.issues.map((issue) => ({
      path: issue.path?.map((p) => String(p.key)).join('.') || '$',
      message: issue.message,
    })),
  }
}

export function compileFieldToJsonSchema(field: TypeFieldDef): Record<string, unknown> {
  let schema: Record<string, unknown>
  switch (field.type) {
    case 'string':
      schema = { type: 'string' }
      break
    case 'number':
      schema = { type: 'number' }
      break
    case 'boolean':
      schema = { type: 'boolean' }
      break
    case 'date':
      schema = { type: 'string', format: 'date-time' }
      break
    case 'epochMs':
      schema = { type: 'integer', format: 'int64', description: 'Unix epoch timestamp in milliseconds' }
      break
    case 'uuid':
      schema = { type: 'string', format: 'uuid' }
      break
    case 'email':
      schema = { type: 'string', format: 'email' }
      break
    case 'url':
      schema = { type: 'string', format: 'uri' }
      break
    case 'enum':
      schema = { type: 'string', ...(field.enumValues?.length ? { enum: field.enumValues } : {}) }
      break
    case 'object':
      schema = field.properties?.length
        ? compileTypeToJsonSchema(field.properties, false)
        : { type: 'object', additionalProperties: true }
      break
    case 'array':
      schema = {
        type: 'array',
        items: compileFieldToJsonSchema({
          name: 'item',
          type: field.itemType || 'string',
          refType: field.refType,
          enumValues: field.enumValues,
          properties: field.properties,
        }),
      }
      break
    case 'ref':
      schema = field.refType
        ? { $ref: `#/components/schemas/${field.refType}` }
        : { type: 'object', additionalProperties: true }
      break
    default:
      schema = {}
  }
  if (field.nullable && typeof schema.type === 'string') {
    schema = { ...schema, type: [schema.type, 'null'] }
  }
  return schema
}

export function compileTypeToJsonSchema(fields: TypeFieldDef[], includeMeta = true): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  const required: string[] = []

  if (includeMeta) {
    properties.id = { type: 'string', format: 'uuid', readOnly: true }
  }

  for (const field of fields) {
    properties[field.name] = compileFieldToJsonSchema(field)
    if (field.required !== false) {
      required.push(field.name)
    }
  }

  if (includeMeta) {
    properties.createdOn = { type: 'integer', format: 'int64', description: 'Unix epoch timestamp in milliseconds', readOnly: true }
    properties.createdBy = { type: 'string', readOnly: true }
    properties.updatedOn = { type: 'integer', format: 'int64', description: 'Unix epoch timestamp in milliseconds', readOnly: true }
    properties.updatedBy = { type: 'string', readOnly: true }
    properties.versionId = { type: 'string', format: 'uuid', readOnly: true }
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  }
}
