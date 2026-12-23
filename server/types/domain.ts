import * as v from 'valibot'

export const FieldTypeSchema = v.picklist([
  'string',
  'number',
  'boolean',
  'date',
  'epochMs',
  'uuid',
  'email',
  'url',
  'enum',
  'object',
  'array',
  'ref',
])

export type FieldType = v.InferOutput<typeof FieldTypeSchema>

export interface TypeFieldDef {
  name: string
  type: FieldType
  required?: boolean
  nullable?: boolean
  fakerHint?: string
  enumValues?: string[]
  refType?: string
  itemType?: FieldType
  properties?: TypeFieldDef[]
}

export const TypeFieldSchema: v.GenericSchema<TypeFieldDef> = v.lazy(() =>
  v.object({
    name: v.pipe(v.string(), v.minLength(1)),
    type: FieldTypeSchema,
    required: v.optional(v.boolean(), true),
    nullable: v.optional(v.boolean(), false),
    fakerHint: v.optional(v.string()),
    enumValues: v.optional(v.array(v.string())),
    refType: v.optional(v.string()),
    itemType: v.optional(FieldTypeSchema),
    properties: v.optional(v.array(TypeFieldSchema)),
  })
)

export const MockAuthConfigSchema = v.object({
  type: v.picklist(['none', 'bearer', 'apiKey', 'basic']),
  headerName: v.optional(v.string()),
  token: v.optional(v.string()),
  username: v.optional(v.string()),
  password: v.optional(v.string()),
})
export type MockAuthConfig = v.InferOutput<typeof MockAuthConfigSchema>

export const LatencyConfigSchema = v.object({
  delayMs: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(30000)), 0),
  jitterMs: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(15000)), 0),
  failureRate: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(100)), 0),
  failureStatus: v.optional(v.pipe(v.number(), v.minValue(400), v.maxValue(599)), 500),
})
export type LatencyConfig = v.InferOutput<typeof LatencyConfigSchema>

export const ConditionIfSchema = v.object({
  type: v.picklist(['*', 'pathParam', 'queryParam', 'header', 'bodyExact', 'bodyKey', 'mockUser']),
  key: v.optional(v.string()),
  operator: v.optional(v.picklist(['eq', 'neq', 'contains', 'exists']), 'eq'),
  value: v.optional(v.string()),
})
export type ConditionIf = v.InferInput<typeof ConditionIfSchema>

export const ConditionThenSchema = v.object({
  type: v.picklist([
    'createRecord',
    'updateRecord',
    'deleteRecord',
    'returnAllRecords',
    'returnRecordByKey',
    'returnRecordByIndex',
    'returnRecordsByQuery',
    'returnStaticJson',
    'returnError',
  ]),
  key: v.optional(v.string()),
  operator: v.optional(v.picklist(['eq', 'neq', 'contains', 'gt', 'lt']), 'eq'),
  value: v.optional(v.string()),
  status: v.optional(v.pipe(v.number(), v.minValue(100), v.maxValue(599)), 200),
  body: v.optional(v.string()),
  headers: v.optional(v.record(v.string(), v.string())),
})
export type ConditionThen = v.InferInput<typeof ConditionThenSchema>

export const ConditionalRuleSchema = v.object({
  id: v.string(),
  name: v.optional(v.string(), ''),
  if: ConditionIfSchema,
  then: ConditionThenSchema,
})
export type ConditionalRule = v.InferInput<typeof ConditionalRuleSchema>

export const HttpMethodSchema = v.picklist(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
export type HttpMethod = v.InferOutput<typeof HttpMethodSchema>

export const EndpointInputSchema = v.object({
  method: HttpMethodSchema,
  path: v.pipe(v.string(), v.minLength(1)),
  summary: v.optional(v.string(), ''),
  enabled: v.optional(v.boolean(), true),
  mode: v.optional(v.picklist(['mock', 'proxy']), 'mock'),
  proxyAppId: v.optional(v.nullable(v.string()), null),
  proxyPathRewrite: v.optional(v.string(), ''),
  typeId: v.optional(v.nullable(v.string()), null),
  usedByAppIds: v.optional(v.array(v.string()), []),
  validatePayload: v.optional(v.boolean(), false),
  mockAuth: v.optional(MockAuthConfigSchema, { type: 'none' }),
  latency: v.optional(LatencyConfigSchema, { delayMs: 0, jitterMs: 0, failureRate: 0, failureStatus: 500 }),
  conditionals: v.optional(v.array(ConditionalRuleSchema), []),
})
export type EndpointInput = v.InferOutput<typeof EndpointInputSchema>
