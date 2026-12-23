import { faker } from '@faker-js/faker'
import type { TypeFieldDef } from '../types/domain'

function invokeFakerHint(hint: string): unknown {
  const parts = hint.split('.')
  if (parts.length !== 2) return undefined
  const [moduleName, methodName] = parts
  const mod = (faker as unknown as Record<string, Record<string, () => unknown>>)[moduleName]
  if (mod && typeof mod[methodName] === 'function') {
    try {
      return mod[methodName]()
    } catch {
      return undefined
    }
  }
  return undefined
}

function inferFromFieldName(name: string): unknown {
  const lower = name.toLowerCase()
  if (lower === 'email' || lower.endsWith('email')) return faker.internet.email()
  if (lower === 'firstname' || lower === 'first_name') return faker.person.firstName()
  if (lower === 'lastname' || lower === 'last_name') return faker.person.lastName()
  if (lower === 'name' || lower === 'fullname' || lower === 'full_name') return faker.person.fullName()
  if (lower === 'username' || lower === 'handle') return faker.internet.username()
  if (lower.includes('phone')) return faker.phone.number()
  if (lower.includes('avatar') || lower.includes('image') || lower.includes('photo')) return faker.image.avatar()
  if (lower.includes('url') || lower.includes('website')) return faker.internet.url()
  if (lower.includes('city')) return faker.location.city()
  if (lower.includes('country')) return faker.location.country()
  if (lower.includes('address') || lower.includes('street')) return faker.location.streetAddress()
  if (lower.includes('company')) return faker.company.name()
  if (lower.includes('title')) return faker.lorem.words({ min: 2, max: 5 })
  if (lower.includes('description') || lower.includes('bio') || lower.includes('summary')) return faker.lorem.sentence()
  if (lower.includes('color')) return faker.color.rgb()
  if (lower.includes('sku') || lower.includes('code')) return faker.string.alphanumeric(8).toUpperCase()
  return undefined
}

function generateFieldValue(
  field: TypeFieldDef,
  allTypesMap: Map<string, TypeFieldDef[]>,
  depth = 0
): unknown {
  if (depth > 6) return null

  if (field.fakerHint) {
    const val = invokeFakerHint(field.fakerHint)
    if (val !== undefined) return val
  }

  switch (field.type) {
    case 'uuid':
      return faker.string.uuid()
    case 'email':
      return faker.internet.email()
    case 'url':
      return faker.internet.url()
    case 'date':
      return faker.date.recent({ days: 60 }).toISOString()
    case 'epochMs':
      return faker.date.recent({ days: 60 }).getTime()
    case 'boolean':
      return faker.datatype.boolean()
    case 'number': {
      const lower = field.name.toLowerCase()
      if (lower.includes('price') || lower.includes('amount') || lower.includes('cost')) {
        return Number(faker.commerce.price({ min: 5, max: 500 }))
      }
      if (lower.includes('age')) return faker.number.int({ min: 18, max: 85 })
      if (lower.includes('rating') || lower.includes('score')) return faker.number.float({ min: 1, max: 5, fractionDigits: 1 })
      return faker.number.int({ min: 1, max: 1000 })
    }
    case 'enum':
      return field.enumValues?.length ? faker.helpers.arrayElement(field.enumValues) : faker.lorem.word()
    case 'string':
      return inferFromFieldName(field.name) ?? faker.lorem.words({ min: 1, max: 3 })
    case 'object':
      if (field.properties?.length) {
        return generateRecordFromType(field.properties, allTypesMap, depth + 1)
      }
      return { key: faker.lorem.word(), value: faker.lorem.word() }
    case 'array': {
      const count = faker.number.int({ min: 1, max: 3 })
      const itemField: TypeFieldDef = {
        name: field.name,
        type: field.itemType || 'string',
        refType: field.refType,
        enumValues: field.enumValues,
        properties: field.properties,
      }
      return Array.from({ length: count }, () => generateFieldValue(itemField, allTypesMap, depth + 1))
    }
    case 'ref': {
      const target = field.refType ? allTypesMap.get(field.refType) : undefined
      if (target) return generateRecordFromType(target, allTypesMap, depth + 1)
      return { id: faker.string.uuid() }
    }
    default:
      return faker.lorem.word()
  }
}

export function generateRecordFromType(
  fields: TypeFieldDef[],
  allTypesMap: Map<string, TypeFieldDef[]> = new Map(),
  depth = 0
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const field of fields) {
    out[field.name] = generateFieldValue(field, allTypesMap, depth)
  }
  return out
}
