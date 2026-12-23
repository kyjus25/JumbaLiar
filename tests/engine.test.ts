import { describe, expect, test, beforeEach } from 'bun:test'
import { resetDbForTests, schema } from '../server/db'
import { validatePayloadWithType, compileTypeToJsonSchema } from '../server/engine/schema-compiler'
import { generateRecordFromType } from '../server/engine/faker-seeder'
import { parseOpenApiSpec } from '../server/importer/openapi-importer'
import { dispatchServiceRequest } from '../server/engine/dispatcher'
import { invalidateEndpointRouter } from '../server/engine/router-cache'
import { generateOpenApiDocument } from '../server/engine/openapi-generator'
import { realtimeBus, type DataChangeEvent, type UiChangeEvent } from '../server/realtime/bus'
import {
  handleDtoMonitorClose,
  handleDtoMonitorMessage,
  handleDtoMonitorOpen,
} from '../server/realtime/dto-monitor'
import { inferFieldsFromExampleJson } from '../src/lib/infer-type'
import type { TypeFieldDef } from '../server/types/domain'

describe('JumbaLiar v2 Core Engine', () => {
  beforeEach(() => {
    resetDbForTests(':memory:')
    invalidateEndpointRouter()
  })

  test('Valibot schema compiler validates payloads and rejects invalid fields', () => {
    const fields: TypeFieldDef[] = [
      { name: 'email', type: 'email', required: true },
      { name: 'age', type: 'number', required: true },
      { name: 'status', type: 'enum', enumValues: ['open', 'closed'], required: true },
    ]

    const good = validatePayloadWithType({ email: 'chef@jumbaliar.dev', age: 34, status: 'open' }, fields)
    expect(good.valid).toBe(true)

    const bad = validatePayloadWithType({ email: 'not-an-email', age: 'thirty', status: 'unknown' }, fields)
    expect(bad.valid).toBe(false)
    if (!bad.valid) {
      expect(bad.issues.length).toBeGreaterThanOrEqual(2)
    }

    const jsonSchema = compileTypeToJsonSchema(fields)
    expect(jsonSchema.type).toBe('object')
  })

  test('Faker seeder generates realistic records from Type fields', () => {
    const fields: TypeFieldDef[] = [
      { name: 'fullName', type: 'string', fakerHint: 'person.fullName' },
      { name: 'email', type: 'email' },
      { name: 'price', type: 'number' },
      { name: 'active', type: 'boolean' },
      { name: 'role', type: 'enum', enumValues: ['chef', 'sous', 'taster'] },
    ]

    const rec = generateRecordFromType(fields)
    expect(typeof rec.fullName).toBe('string')
    expect(String(rec.email)).toContain('@')
    expect(typeof rec.price).toBe('number')
    expect(typeof rec.active).toBe('boolean')
    expect(['chef', 'sous', 'taster']).toContain(String(rec.role))
  })

  test('OpenAPI importer parses v1 (Swagger 1.2), v2 (Swagger 2.0), and v3 (OpenAPI 3.1 YAML)', () => {
    const v1Spec = JSON.stringify({
      swaggerVersion: '1.2',
      apiVersion: '1.0',
      models: {
        Pet: {
          properties: {
            name: { type: 'string' },
            age: { type: 'integer' },
          },
        },
      },
      apis: [
        {
          path: '/pets',
          operations: [{ method: 'GET', summary: 'List pets', type: 'Pet' }],
        },
      ],
    })
    const v1 = parseOpenApiSpec(v1Spec)
    expect(v1.detectedVersion).toBe('v1')
    expect(v1.types[0].name).toBe('Pet')
    expect(v1.endpoints[0].path).toBe('/pets')

    const v2Spec = JSON.stringify({
      swagger: '2.0',
      info: { title: 'Legacy API', version: '2.0' },
      definitions: {
        Dish: { properties: { title: { type: 'string' } } },
      },
      paths: {
        '/dishes/{id}': {
          get: {
            summary: 'Get dish',
            responses: { '200': { schema: { $ref: '#/definitions/Dish' } } },
          },
        },
      },
    })
    const v2 = parseOpenApiSpec(v2Spec)
    expect(v2.detectedVersion).toBe('v2')
    expect(v2.endpoints[0].path).toBe('/dishes/:id')
    expect(v2.endpoints[0].typeName).toBe('Dish')

    const v3Yaml = `
openapi: 3.1.0
info:
  title: Spice Store
  version: 3.1.0
components:
  schemas:
    Spice:
      type: object
      properties:
        name:
          type: string
        heat:
          type: number
paths:
  /spices:
    post:
      summary: Create spice
      requestBody:
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Spice'
      responses:
        '201':
          description: Created
`
    const v3 = parseOpenApiSpec(v3Yaml)
    expect(v3.detectedVersion).toBe('v3')
    expect(v3.types[0].name).toBe('Spice')
    expect(v3.endpoints[0].method).toBe('POST')
    expect(v3.endpoints[0].typeName).toBe('Spice')
  })

  test('Dynamic router dispatches conditional mock CRUD, Valibot validation, SSE events, and live OpenAPI 3.1', async () => {
    const db = resetDbForTests(':memory:')
    const now = new Date()
    const typeId = crypto.randomUUID()

    await db.insert(schema.types).values({
      id: typeId,
      name: 'Order',
      description: 'Test orders',
      schemaJson: JSON.stringify([
        { name: 'customerEmail', type: 'email', required: true },
        { name: 'total', type: 'number', required: true },
      ]),
      createdAt: now,
      updatedAt: now,
    })

    await db.insert(schema.endpoints).values([
      {
        id: crypto.randomUUID(),
        method: 'POST',
        path: '/orders',
        summary: 'Create order',
        enabled: true,
        mode: 'mock',
        typeId,
        validatePayload: true,
        mockAuthJson: JSON.stringify({ type: 'bearer', token: 'secret-spice' }),
        latencyJson: '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}',
        conditionalsJson: JSON.stringify([
          { id: 'r1', name: 'Create', if: { type: '*' }, then: { type: 'createRecord', status: 201 } },
        ]),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        method: 'GET',
        path: '/orders',
        summary: 'List orders',
        enabled: true,
        mode: 'mock',
        typeId,
        validatePayload: false,
        mockAuthJson: '{"type":"none"}',
        latencyJson: '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}',
        conditionalsJson: JSON.stringify([
          { id: 'r2', name: 'List', if: { type: '*' }, then: { type: 'returnAllRecords', status: 200 } },
        ]),
        createdAt: now,
        updatedAt: now,
      },
    ])
    invalidateEndpointRouter()

    // 1. Mock Auth rejects missing Bearer token
    const unauth = await dispatchServiceRequest({
      method: 'POST',
      subPath: 'orders',
      query: {},
      headers: {},
      body: { customerEmail: 'a@b.com', total: 42 },
      rawQueryString: '',
    })
    expect(unauth.status).toBe(401)

    // 2. Valibot rejects invalid email
    const invalid = await dispatchServiceRequest({
      method: 'POST',
      subPath: 'orders',
      query: {},
      headers: { authorization: 'Bearer secret-spice' },
      body: { customerEmail: 'bad-email', total: 42 },
      rawQueryString: '',
    })
    expect(invalid.status).toBe(422)

    // 3. Valid POST creates record and emits SSE change event
    const events: DataChangeEvent[] = []
    const unsub = realtimeBus.onDataChange((e) => events.push(e))

    const created = await dispatchServiceRequest({
      method: 'POST',
      subPath: 'orders',
      query: {},
      headers: { authorization: 'Bearer secret-spice' },
      body: { customerEmail: 'gumbo@team.dev', total: 29.5 },
      rawQueryString: '',
    })
    unsub()

    expect(created.status).toBe(201)
    expect(events.length).toBe(1)
    expect(events[0].changeType).toBe('CREATED')
    expect(events[0].typeName).toBe('Order')

    // 4. GET returns created record
    const list = await dispatchServiceRequest({
      method: 'GET',
      subPath: 'orders',
      query: {},
      headers: {},
      body: undefined,
      rawQueryString: '',
    })
    expect(list.status).toBe(200)
    expect(Array.isArray(list.body)).toBe(true)
    expect((list.body as unknown[]).length).toBe(1)

    // 5. OpenAPI 3.1 generator includes /services/orders and Order schema
    const openapi = await generateOpenApiDocument('http://localhost:3000')
    expect(openapi.openapi).toBe('3.1.0')
    expect(openapi.paths['/services/orders']).toBeDefined()
    expect(openapi.components.schemas['Order']).toBeDefined()
  })

  test('Explicit per-endpoint Proxy mode forwards only to selected Application', async () => {
    const upstream = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        return Response.json({
          proxiedFrom: 'upstream-test',
          path: url.pathname,
          header: req.headers.get('x-app-header'),
        })
      },
    })

    try {
      const db = resetDbForTests(':memory:')
      const now = new Date()
      const appId = crypto.randomUUID()

      await db.insert(schema.applications).values({
        id: appId,
        name: 'Upstream Kitchen',
        slug: 'upstream-kitchen',
        colorHex: '#3B82F6',
        baseUrl: `http://127.0.0.1:${upstream.port}`,
        allowInsecureTls: false,
        defaultHeadersJson: JSON.stringify({ 'x-app-header': 'bayou' }),
        createdAt: now,
        updatedAt: now,
      })

      await db.insert(schema.endpoints).values({
        id: crypto.randomUUID(),
        method: 'GET',
        path: '/external/:id',
        summary: 'Proxy to upstream',
        enabled: true,
        mode: 'proxy',
        proxyAppId: appId,
        proxyPathRewrite: '/v1/items/:id',
        createdAt: now,
        updatedAt: now,
      })
      invalidateEndpointRouter()

      const res = await dispatchServiceRequest({
        method: 'GET',
        subPath: 'external/42',
        query: {},
        headers: {},
        body: undefined,
        rawQueryString: '',
      })

      expect(res.mode).toBe('proxy')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        proxiedFrom: 'upstream-test',
        path: '/v1/items/42',
        header: 'bayou',
      })
    } finally {
      upstream.stop(true)
    }
  })

  test('Template tags ({{params.id}}, {{query.env}}, {{body.name}}) interpolate in mock responses and JSON mapper infers Types', async () => {
    const inferred = inferFieldsFromExampleJson(
      JSON.stringify({
        id: 'skip-meta',
        email: 'ada@example.com',
        website: 'https://example.com',
        score: 99,
        active: true,
        tags: ['vip'],
      })
    )
    expect(inferred.find((f) => f.name === 'email')?.type).toBe('email')
    expect(inferred.find((f) => f.name === 'website')?.type).toBe('url')
    expect(inferred.find((f) => f.name === 'score')?.type).toBe('number')
    expect(inferred.find((f) => f.name === 'active')?.type).toBe('boolean')
    expect(inferred.find((f) => f.name === 'tags')?.type).toBe('array')

    const db = resetDbForTests(':memory:')
    const now = new Date()
    await db.insert(schema.endpoints).values({
      id: crypto.randomUUID(),
      method: 'POST',
      path: '/echo/:id',
      summary: 'Echo tags',
      enabled: true,
      mode: 'mock',
      conditionalsJson: JSON.stringify([
        {
          id: 'r1',
          name: 'Echo',
          if: { type: '*' },
          then: {
            type: 'returnStaticJson',
            status: 200,
            body: '{"itemId":"{{params.id}}","env":"{{query.env}}","who":"{{body.name}}"}',
          },
        },
      ]),
      createdAt: now,
      updatedAt: now,
    })
    invalidateEndpointRouter()

    const res = await dispatchServiceRequest({
      method: 'POST',
      subPath: 'echo/77',
      query: { env: 'staging' },
      headers: {},
      body: { name: 'Ada' },
      rawQueryString: 'env=staging',
    })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ itemId: '77', env: 'staging', who: 'Ada' })
  })

  test('/ws/dtoMonitor protocol (auth, watch, ping, and live fake data change push) + SSE ui_change events', async () => {
    const db = resetDbForTests(':memory:')
    const now = new Date()
    await db.insert(schema.users).values({
      id: crypto.randomUUID(),
      email: 'justin@pavlov.dev',
      firstName: 'Justin',
      lastName: 'White',
      passwordHash: 'hash',
      role: 'admin',
      active: true,
      createdAt: now,
      updatedAt: now,
    })

    const received: string[] = []
    const peer = {
      id: 'peer-1',
      send(data: string) {
        received.push(data)
      },
    }

    handleDtoMonitorOpen(peer)
    expect(received[0]).toMatch(/^Connected SessionId: [0-9a-f-]+$/)

    await handleDtoMonitorMessage(peer, 'auth 61b95049-d54a-444c-abd9-e6b2363df1ad')
    expect(received[1]).toBe('Logged in as Justin White')

    await handleDtoMonitorMessage(peer, 'watch dhc.osgi.user.api.dto.Unit')
    expect(received[2]).toBe('Watch added for dhc.osgi.user.api.dto.Unit')

    await handleDtoMonitorMessage(peer, 'ping')
    expect(received[3]).toBe(': Pong')

    // Emit a fake data change for Type "Unit" and verify both WS peer & UI SSE bus receive it
    const uiEvents: UiChangeEvent[] = []
    const unsubUi = realtimeBus.onUiChange((e) => uiEvents.push(e))

    realtimeBus.emitDataChange({
      changeType: 'UPDATED',
      typeName: 'Unit',
      typeId: 'type-unit-1',
      id: 'unit-101',
      data: { number: '101A' },
      timestamp: Date.now(),
    })

    unsubUi()
    handleDtoMonitorClose(peer)

    expect(received.length).toBe(5)
    const pushed = JSON.parse(received[4])
    expect(pushed.changeType).toBe('UPDATED')
    expect(pushed.dtoName).toBe('dhc.osgi.user.api.dto.Unit')
    expect(pushed.id).toBe('unit-101')
    expect(uiEvents.length).toBe(1)
    expect(uiEvents[0].resource).toBe('records')
  })
})
