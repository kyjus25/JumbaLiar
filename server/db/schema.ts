import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'editor', 'viewer'] }).notNull().default('editor'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  role: text('role', { enum: ['admin', 'editor', 'viewer'] }).notNull().default('editor'),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
})

export const applications = sqliteTable('applications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  colorHex: text('color_hex').notNull().default('#E85D2A'),
  baseUrl: text('base_url').notNull().default(''),
  allowInsecureTls: integer('allow_insecure_tls', { mode: 'boolean' }).notNull().default(false),
  defaultHeadersJson: text('default_headers_json').notNull().default('{}'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const types = sqliteTable('types', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  schemaJson: text('schema_json').notNull().default('[]'),
  createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const typeRecords = sqliteTable('type_records', {
  id: text('id').primaryKey(),
  typeId: text('type_id')
    .notNull()
    .references(() => types.id, { onDelete: 'cascade' }),
  dataJson: text('data_json').notNull(),
  createdBy: text('created_by').notNull().default('system'),
  updatedBy: text('updated_by').notNull().default('system'),
  versionId: text('version_id').notNull().default(''),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const endpoints = sqliteTable('endpoints', {
  id: text('id').primaryKey(),
  method: text('method', { enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }).notNull(),
  path: text('path').notNull(),
  summary: text('summary').notNull().default(''),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  mode: text('mode', { enum: ['mock', 'proxy'] }).notNull().default('mock'),
  proxyAppId: text('proxy_app_id').references(() => applications.id, { onDelete: 'set null' }),
  proxyPathRewrite: text('proxy_path_rewrite').notNull().default(''),
  typeId: text('type_id').references(() => types.id, { onDelete: 'set null' }),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'set null' }),
  usedByAppIdsJson: text('used_by_app_ids_json').notNull().default('[]'),
  validatePayload: integer('validate_payload', { mode: 'boolean' }).notNull().default(false),
  mockAuthJson: text('mock_auth_json').notNull().default('{"type":"none"}'),
  latencyJson: text('latency_json').notNull().default('{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}'),
  conditionalsJson: text('conditionals_json').notNull().default('[]'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const mediaAssets = sqliteTable('media_assets', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  width: integer('width'),
  height: integer('height'),
  uploadedBy: text('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
})

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const trafficLogs = sqliteTable('traffic_logs', {
  id: text('id').primaryKey(),
  timestamp: integer('timestamp', { mode: 'timestamp_ms' }).notNull(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  mode: text('mode').notNull(), // 'mock' | 'proxy' | 'unmatched'
  endpointId: text('endpoint_id'),
  matchedRule: text('matched_rule'),
  proxyTarget: text('proxy_target'),
  status: integer('status').notNull(),
  durationMs: integer('duration_ms').notNull(),
  reqHeadersJson: text('req_headers_json').notNull().default('{}'),
  reqBodyJson: text('req_body_json'),
  resHeadersJson: text('res_headers_json').notNull().default('{}'),
  resBodyJson: text('res_body_json'),
})
