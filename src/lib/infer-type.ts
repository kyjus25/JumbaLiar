import type { FieldType, TypeFieldDef } from '@/lib/api'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/

function inferPrimitiveType(val: unknown): FieldType {
  if (typeof val === 'number') {
    if (Number.isInteger(val) && val >= 1_000_000_000_000 && val <= 9_999_999_999_999) {
      return 'epochMs'
    }
    return 'number'
  }
  if (typeof val === 'boolean') return 'boolean'
  if (typeof val === 'string') {
    if (UUID_RE.test(val)) return 'uuid'
    if (EMAIL_RE.test(val)) return 'email'
    if (ISO_DATE_RE.test(val)) return 'date'
    if (val.startsWith('http://') || val.startsWith('https://')) return 'url'
    return 'string'
  }
  return 'string'
}

export function inferFieldsFromExampleJson(rawJson: string): TypeFieldDef[] {
  const parsed = JSON.parse(rawJson)
  const target = Array.isArray(parsed) ? parsed[0] : parsed
  if (!target || typeof target !== 'object' || Array.isArray(target)) {
    throw new Error('Example JSON must be an object (or an array containing an object).')
  }
  return inferObjectFields(target as Record<string, unknown>)
}

const AUDITED_FIELD_NAMES = new Set(['id', 'createdOn', 'createdBy', 'updatedOn', 'updatedBy', 'versionId', 'createdAt', 'updatedAt'])

function inferObjectFields(obj: Record<string, unknown>): TypeFieldDef[] {
  const fields: TypeFieldDef[] = []
  for (const [key, val] of Object.entries(obj)) {
    if (AUDITED_FIELD_NAMES.has(key)) continue

    if (val === null || val === undefined) {
      fields.push({ name: key, type: 'string', required: false, nullable: true })
      continue
    }

    if (Array.isArray(val)) {
      const first = val[0]
      if (first && typeof first === 'object' && !Array.isArray(first)) {
        fields.push({
          name: key,
          type: 'array',
          itemType: 'object',
          properties: inferObjectFields(first as Record<string, unknown>),
          required: true,
        })
      } else {
        fields.push({
          name: key,
          type: 'array',
          itemType: first !== undefined ? inferPrimitiveType(first) : 'string',
          required: true,
        })
      }
      continue
    }

    if (typeof val === 'object') {
      fields.push({
        name: key,
        type: 'object',
        properties: inferObjectFields(val as Record<string, unknown>),
        required: true,
      })
      continue
    }

    fields.push({
      name: key,
      type: inferPrimitiveType(val),
      required: true,
    })
  }
  return fields
}
