import React, { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Braces,
  Copy,
  CopyPlus,
  Database,
  GitBranch,
  Layers,
  Play,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  api,
  type Application,
  type ConditionalRule,
  type EndpointModel,
  type HttpMethod,
  type TypeModel,
} from '@/lib/api'
import { inferFieldsFromExampleJson } from '@/lib/infer-type'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn, methodBadgeClass } from '@/lib/utils'

interface EndpointsViewProps {
  endpoints: EndpointModel[]
  types: TypeModel[]
  applications: Application[]
  canEdit: boolean
  onRefresh: () => Promise<void>
  initialTypeId?: string | null
  onClearInitialType?: () => void
  onGoToTypes?: () => void
  selectedIdFromRoute?: string | 'new' | 'pick' | null
  onSelectId?: (id: string | 'new' | 'pick' | null) => void
}

type EndpointDraft = Omit<EndpointModel, 'id' | 'ownerId' | 'createdAt'>

interface ContextTag {
  label: string
  category: 'params' | 'body' | 'query' | 'header'
  ifType: ConditionalRule['if']['type']
  key: string
  template: string
}

function extractPathParams(pathStr: string): string[] {
  const matches = [...pathStr.matchAll(/:([a-zA-Z0-9_]+)/g)]
  return [...new Set(matches.map((m) => m[1]))]
}

function buildContextTags(draft: EndpointDraft, linkedType?: TypeModel): ContextTag[] {
  const tags: ContextTag[] = []

  for (const param of extractPathParams(draft.path)) {
    tags.push({
      label: `params.${param}`,
      category: 'params',
      ifType: 'pathParam',
      key: param,
      template: `{{params.${param}}}`,
    })
  }

  const hasBody = ['POST', 'PUT', 'PATCH'].includes(draft.method)
  if (hasBody) {
    if (linkedType && linkedType.fields.length > 0) {
      for (const f of linkedType.fields) {
        tags.push({
          label: `body.${f.name}`,
          category: 'body',
          ifType: 'bodyKey',
          key: f.name,
          template: `{{body.${f.name}}}`,
        })
      }
    } else {
      tags.push({
        label: 'body.<key>',
        category: 'body',
        ifType: 'bodyKey',
        key: 'key',
        template: '{{body.key}}',
      })
    }
  }

  tags.push(
    { label: 'query.<key>', category: 'query', ifType: 'queryParam', key: 'filter', template: '{{query.filter}}' },
    { label: 'header.<key>', category: 'header', ifType: 'header', key: 'x-env', template: '{{header.x-env}}' }
  )

  return tags
}

function tagPillColor(category: ContextTag['category']): string {
  switch (category) {
    case 'params':
      return 'bg-primary/10 text-primary border-primary/25 hover:bg-primary/20'
    case 'body':
      return 'bg-bayou/10 text-bayou border-bayou/25 hover:bg-bayou/20'
    case 'query':
      return 'bg-okra/10 text-okra border-okra/25 hover:bg-okra/20'
    case 'header':
      return 'bg-saffron/10 text-saffron border-saffron/25 hover:bg-saffron/20'
  }
}

function summarizeRule(rule: ConditionalRule, typeName?: string): string {
  const ifPart =
    rule.if.type === '*'
      ? 'Always'
      : rule.if.type === 'pathParam'
        ? `params.${rule.if.key || '?'} ${rule.if.operator || '='} "${rule.if.value || ''}"`
        : rule.if.type === 'queryParam'
          ? `query.${rule.if.key || '?'} ${rule.if.operator || '='} "${rule.if.value || ''}"`
          : rule.if.type === 'header'
            ? `header.${rule.if.key || '?'} ${rule.if.operator || '='} "${rule.if.value || ''}"`
            : rule.if.type === 'bodyKey'
              ? `body.${rule.if.key || '?'} ${rule.if.operator || '='} "${rule.if.value || ''}"`
              : rule.if.type === 'mockUser'
                ? `user ${rule.if.operator || '='} "${rule.if.value || ''}"`
                : 'body matches exact JSON'

  const tLabel = typeName || 'Type'
  const thenMap: Record<ConditionalRule['then']['type'], string> = {
    returnStaticJson: `return JSON (${rule.then.status ?? 200})`,
    returnAllRecords: `return all ${tLabel} records`,
    returnRecordByKey: `find ${tLabel} where ${rule.then.key || 'id'} = ${rule.then.value || ':id'}`,
    returnRecordByIndex: `return ${tLabel}[${rule.then.value || '0'}]`,
    returnRecordsByQuery: `filter ${tLabel} by query`,
    createRecord: `create ${tLabel} record (${rule.then.status ?? 201})`,
    updateRecord: `update ${tLabel} record`,
    deleteRecord: `delete ${tLabel} record`,
    returnError: `return HTTP ${rule.then.status ?? 400} error`,
  }

  return `IF ${ifPart} → THEN ${thenMap[rule.then.type]}`
}

function makePresetDraft(preset: 'static' | 'crud' | 'proxy', firstType?: TypeModel, firstApp?: Application): EndpointDraft {
  return {
    method: 'GET',
    path: preset === 'crud' && firstType ? `/${firstType.name.toLowerCase()}` : '/hello',
    summary: '',
    enabled: true,
    mode: preset === 'proxy' ? 'proxy' : 'mock',
    proxyAppId: preset === 'proxy' ? (firstApp?.id ?? null) : null,
    proxyPathRewrite: '',
    typeId: firstType?.id ?? null,
    usedByAppIds: [],
    validatePayload: false,
    mockAuth: { type: 'none' },
    latency: { delayMs: 0, jitterMs: 0, failureRate: 0, failureStatus: 500 },
    conditionals: [
      {
        id: crypto.randomUUID(),
        name: 'Default',
        if: { type: '*' },
        then:
          preset === 'crud' && firstType
            ? { type: 'returnAllRecords', status: 200 }
            : {
                type: 'returnStaticJson',
                status: 200,
                body: '{\n  "message": "Hello from JumbaLiar"\n}',
              },
      },
    ],
  }
}

export function EndpointsView({
  endpoints,
  types,
  applications,
  canEdit,
  onRefresh,
  initialTypeId,
  onClearInitialType,
  onGoToTypes,
  selectedIdFromRoute = null,
  onSelectId,
}: EndpointsViewProps) {
  const [localSelectedId, setLocalSelectedId] = useState<string | 'new' | 'pick' | null>(() =>
    initialTypeId ? 'new' : selectedIdFromRoute
  )
  const [pickedPreset, setPickedPreset] = useState(false)
  const selectedId = onSelectId
    ? selectedIdFromRoute === 'pick' && pickedPreset
      ? 'new'
      : selectedIdFromRoute
    : localSelectedId
  const setSelectedId = (id: string | 'new' | 'pick' | null) => {
    setLocalSelectedId(id)
    if (id === 'new') setPickedPreset(true)
    else setPickedPreset(false)
    onSelectId?.(id)
  }
  const [draft, setDraft] = useState<EndpointDraft>(() => {
    if (initialTypeId) {
      const target = types.find((t) => t.id === initialTypeId)
      return makePresetDraft('crud', target, applications[0])
    }
    const first = endpoints[0]
    if (!first) return makePresetDraft('static', types[0], applications[0])
    const { id: _id, ownerId: _o, createdAt: _c, ...rest } = first
    return rest
  })

  const [showInlineTypeMapper, setShowInlineTypeMapper] = useState(false)
  const [inlineTypeName, setInlineTypeName] = useState('')
  const [inlineExampleJson, setInlineExampleJson] = useState(
    '{\n  "email": "customer@example.com",\n  "total": 49.99,\n  "status": "paid"\n}'
  )

  // Generic CRUD bulk generator dialog state
  const [showCrudDialog, setShowCrudDialog] = useState(false)
  const [crudTypeId, setCrudTypeId] = useState<string>(types[0]?.id || '')
  const [crudBasePath, setCrudBasePath] = useState<string>(
    types[0] ? `/${types[0].name.toLowerCase()}` : '/item'
  )
  const [crudValidate, setCrudValidate] = useState(false)
  const [crudOps, setCrudOps] = useState({
    list: true,
    getOne: true,
    create: true,
    update: true,
    remove: true,
  })
  const [crudBusy, setCrudBusy] = useState(false)

  const [showRules, setShowRules] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const [showChaos, setShowChaos] = useState(false)

  const [search, setSearch] = useState('')
  const [modeFilter, setModeFilter] = useState<'all' | 'mock' | 'proxy'>('all')
  const [methodFilter, setMethodFilter] = useState<string>('ALL')
  const [typeFilter, setTypeFilter] = useState<string>('ALL')
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<{ status: number; body: string; ms: number } | null>(null)

  React.useEffect(() => {
    if (initialTypeId) {
      const target = types.find((t) => t.id === initialTypeId)
      setDraft(makePresetDraft('crud', target, applications[0]))
      setShowRules(false)
      setShowAuth(false)
      setShowChaos(false)
      onClearInitialType?.()
    } else if (selectedId && selectedId !== 'new' && selectedId !== 'pick') {
      const found = endpoints.find((e) => e.id === selectedId)
      if (found) {
        const { id: _id, ownerId: _o, createdAt: _c, ...rest } = found
        const cloned = structuredClone(rest)
        if (cloned.conditionals.length === 0) {
          cloned.conditionals = [
            { id: crypto.randomUUID(), name: 'Default', if: { type: '*' }, then: { type: 'returnStaticJson', status: 200, body: '{}' } },
          ]
        }
        setDraft(cloned)
        setShowRules(cloned.conditionals.length > 1 || cloned.conditionals[0]?.if.type !== '*')
        setShowAuth(cloned.mockAuth.type !== 'none')
        setShowChaos(
          (cloned.latency.delayMs || 0) > 0 ||
            (cloned.latency.jitterMs || 0) > 0 ||
            (cloned.latency.failureRate || 0) > 0
        )
      }
    }
  }, [initialTypeId, selectedId, endpoints, types, applications, onClearInitialType])

  const linkedType = useMemo(() => types.find((t) => t.id === draft.typeId), [types, draft.typeId])
  const contextTags = useMemo(() => buildContextTags(draft, linkedType), [draft, linkedType])
  const pathParams = useMemo(() => extractPathParams(draft.path), [draft.path])
  const typeNameById = useMemo(() => new Map(types.map((t) => [t.id, t.name])), [types])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return endpoints.filter((e) => {
      if (modeFilter !== 'all' && e.mode !== modeFilter) return false
      if (methodFilter !== 'ALL' && e.method !== methodFilter) return false
      if (typeFilter !== 'ALL' && e.typeId !== typeFilter) return false
      if (!q) return true
      return (
        e.path.toLowerCase().includes(q) ||
        e.method.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.mode.includes(q)
      )
    })
  }, [endpoints, search, modeFilter, methodFilter, typeFilter])

  async function handleToggleEnabled(ep: EndpointModel, nextEnabled: boolean) {
    if (!canEdit) return
    const { id, ownerId: _o, createdAt: _c, ...rest } = ep
    await api.endpoints.update(id, { ...rest, enabled: nextEnabled })
    await onRefresh()
    toast.success(`${ep.method} /services${ep.path} ${nextEnabled ? 'enabled' : 'paused'}.`)
  }

  async function handleDuplicateEndpoint(ep: EndpointModel) {
    if (!canEdit) return
    const { id: _id, ownerId: _o, createdAt: _c, ...rest } = ep
    const created = await api.endpoints.create({
      ...rest,
      path: `${rest.path}-copy`,
      summary: rest.summary ? `${rest.summary} (Copy)` : '',
    })
    await onRefresh()
    toast.success(`Duplicated to /services${created.path}`)
  }

  function selectEndpoint(ep: EndpointModel) {
    setSelectedId(ep.id)
    const { id: _id, ownerId: _o, createdAt: _c, ...rest } = ep
    const cloned = structuredClone(rest)
    if (cloned.conditionals.length === 0) {
      cloned.conditionals = [
        { id: crypto.randomUUID(), name: 'Default', if: { type: '*' }, then: { type: 'returnStaticJson', status: 200, body: '{}' } },
      ]
    }
    setDraft(cloned)
    setShowRules(cloned.conditionals.length > 1 || cloned.conditionals[0]?.if.type !== '*')
    setShowAuth(cloned.mockAuth.type !== 'none')
    setShowChaos(
      (cloned.latency.delayMs || 0) > 0 ||
        (cloned.latency.jitterMs || 0) > 0 ||
        (cloned.latency.failureRate || 0) > 0
    )
    setTestResult(null)
  }

  function startPreset(preset: 'static' | 'crud' | 'proxy') {
    setSelectedId('new')
    setDraft(makePresetDraft(preset, types[0], applications[0]))
    setShowRules(false)
    setShowAuth(false)
    setShowChaos(false)
    setTestResult(null)
  }

  function openGenericCrudDialog() {
    const first = types[0]
    setCrudTypeId(first?.id || '')
    setCrudBasePath(first ? `/${first.name.toLowerCase()}` : '/item')
    setCrudValidate(false)
    setCrudOps({ list: true, getOne: true, create: true, update: true, remove: true })
    setShowCrudDialog(true)
  }

  async function handleGenerateCrud() {
    if (!canEdit) return
    const targetType = types.find((t) => t.id === crudTypeId)
    if (!targetType) {
      toast.error('Select a Type first.')
      return
    }
    const cleanBase = '/' + crudBasePath.trim().replace(/^\/+|\/+$/g, '')
    const baseCommon = {
      enabled: true,
      mode: 'mock' as const,
      proxyAppId: null,
      proxyPathRewrite: '',
      typeId: targetType.id,
      usedByAppIds: [],
      mockAuth: { type: 'none' as const },
      latency: { delayMs: 0, jitterMs: 0, failureRate: 0, failureStatus: 500 },
    }

    const toCreate: EndpointDraft[] = []
    if (crudOps.list) {
      toCreate.push({
        ...baseCommon,
        method: 'GET',
        path: cleanBase,
        summary: `List all ${targetType.name} records`,
        validatePayload: false,
        conditionals: [
          { id: crypto.randomUUID(), name: 'List all', if: { type: '*' }, then: { type: 'returnAllRecords', status: 200 } },
        ],
      })
    }
    if (crudOps.getOne) {
      toCreate.push({
        ...baseCommon,
        method: 'GET',
        path: `${cleanBase}/:id`,
        summary: `Get ${targetType.name} by ID`,
        validatePayload: false,
        conditionals: [
          {
            id: crypto.randomUUID(),
            name: 'Find by ID',
            if: { type: '*' },
            then: { type: 'returnRecordByKey', key: 'id', operator: 'eq', value: ':id', status: 200 },
          },
        ],
      })
    }
    if (crudOps.create) {
      toCreate.push({
        ...baseCommon,
        method: 'POST',
        path: cleanBase,
        summary: `Create ${targetType.name}`,
        validatePayload: crudValidate,
        conditionals: [
          { id: crypto.randomUUID(), name: 'Create', if: { type: '*' }, then: { type: 'createRecord', status: 201 } },
        ],
      })
    }
    if (crudOps.update) {
      toCreate.push({
        ...baseCommon,
        method: 'PUT',
        path: `${cleanBase}/:id`,
        summary: `Update ${targetType.name}`,
        validatePayload: crudValidate,
        conditionals: [
          { id: crypto.randomUUID(), name: 'Update', if: { type: '*' }, then: { type: 'updateRecord', value: ':id', status: 200 } },
        ],
      })
    }
    if (crudOps.remove) {
      toCreate.push({
        ...baseCommon,
        method: 'DELETE',
        path: `${cleanBase}/:id`,
        summary: `Delete ${targetType.name}`,
        validatePayload: false,
        conditionals: [
          { id: crypto.randomUUID(), name: 'Delete', if: { type: '*' }, then: { type: 'deleteRecord', value: ':id', status: 200 } },
        ],
      })
    }

    if (toCreate.length === 0) {
      toast.error('Select at least one CRUD operation to generate.')
      return
    }

    setCrudBusy(true)
    try {
      const res = await api.endpoints.bulkCreate(toCreate)
      await onRefresh()
      setShowCrudDialog(false)
      setSelectedId(null)
      toast.success(`Generated ${res.created} CRUD endpoints for ${targetType.name} under /services${cleanBase}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate CRUD endpoints')
    } finally {
      setCrudBusy(false)
    }
  }

  async function handleSave() {
    if (!canEdit) return
    if (!draft.typeId) {
      toast.error('Select a Type (or map one from example JSON) before saving this endpoint.')
      return
    }
    setSaving(true)
    try {
      if (selectedId === 'new' || !selectedId || selectedId === 'pick') {
        const created = await api.endpoints.create(draft)
        await onRefresh()
        setSelectedId(created.id)
        toast.success(`Endpoint live at /services${created.path}`)
      } else {
        await api.endpoints.update(selectedId, draft)
        await onRefresh()
        toast.success('Endpoint saved and active immediately.')
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateTypeFromExample() {
    if (!canEdit) return
    const cleanName = inlineTypeName.trim()
    if (!cleanName) {
      toast.error('Enter a name for the new Type (e.g. Order).')
      return
    }
    try {
      const fields = inferFieldsFromExampleJson(inlineExampleJson)
      const created = await api.types.create({
        name: cleanName,
        description: 'Mapped from example JSON',
        fields,
      })
      await onRefresh()
      setDraft({ ...draft, typeId: created.id })
      setShowInlineTypeMapper(false)
      setInlineTypeName('')
      toast.success(`Mapped Type "${created.name}" (${fields.length} fields) and linked it.`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not map example JSON')
    }
  }

  async function handleDelete(targetId?: string) {
    const idToDelete = targetId ?? (selectedId && selectedId !== 'new' && selectedId !== 'pick' ? selectedId : null)
    if (!canEdit || !idToDelete) return
    await api.endpoints.remove(idToDelete)
    await onRefresh()
    toast.success('Endpoint deleted.')
    if (selectedId === idToDelete) {
      setSelectedId(null)
    }
  }

  async function handleQuickTest() {
    const resolvedPath = draft.path.replace(/:([a-zA-Z0-9_]+)/g, '123')
    const url = `/services${resolvedPath.startsWith('/') ? '' : '/'}${resolvedPath}`
    const started = performance.now()
    try {
      const res = await fetch(url, {
        method: draft.method,
        headers: draft.method !== 'GET' && draft.method !== 'DELETE' ? { 'content-type': 'application/json' } : {},
        body: draft.method !== 'GET' && draft.method !== 'DELETE' ? '{}' : undefined,
      })
      const text = await res.text()
      let formatted = text
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        // plain text
      }
      setTestResult({ status: res.status, body: formatted, ms: Math.round(performance.now() - started) })
    } catch (err: unknown) {
      setTestResult({ status: 0, body: String(err), ms: Math.round(performance.now() - started) })
    }
  }

  function updateRule(idx: number, patch: Partial<ConditionalRule>) {
    const copy = [...draft.conditionals]
    copy[idx] = { ...copy[idx], ...patch }
    setDraft({ ...draft, conditionals: copy })
  }

  function addConditionalRule() {
    const firstTag = contextTags[0]
    const next: ConditionalRule = {
      id: crypto.randomUUID(),
      name: `When ${firstTag?.label || 'condition'} matches`,
      if: firstTag
        ? { type: firstTag.ifType, key: firstTag.key, operator: 'eq', value: '' }
        : { type: 'queryParam', key: 'mode', operator: 'eq', value: 'test' },
      then: { type: 'returnStaticJson', status: 200, body: '{\n  "matched": true\n}' },
    }
    const catchAllIdx = draft.conditionals.findIndex((r) => r.if.type === '*')
    const copy = [...draft.conditionals]
    if (catchAllIdx >= 0) {
      copy.splice(catchAllIdx, 0, next)
    } else {
      copy.push(next)
    }
    setDraft({ ...draft, conditionals: copy })
    setShowRules(true)
  }

  function removeRule(idx: number) {
    const remaining = draft.conditionals.filter((_, i) => i !== idx)
    setDraft({
      ...draft,
      conditionals:
        remaining.length > 0
          ? remaining
          : [{ id: crypto.randomUUID(), name: 'Default', if: { type: '*' }, then: { type: 'returnStaticJson', status: 200, body: '{}' } }],
    })
  }

  function applyTagToRuleIf(idx: number, tag: ContextTag) {
    updateRule(idx, {
      if: {
        type: tag.ifType,
        key: tag.key,
        operator: 'eq',
        value: draft.conditionals[idx]?.if.value || '',
      },
    })
  }

  function insertTagIntoRuleBody(idx: number, tag: ContextTag) {
    const rule = draft.conditionals[idx]
    if (!rule) return
    const current = rule.then.body || '{}'
    try {
      const parsed = JSON.parse(current)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const propName = tag.key === 'key' ? 'value' : tag.key
        parsed[propName] = tag.template
        updateRule(idx, { then: { ...rule.then, body: JSON.stringify(parsed, null, 2) } })
        return
      }
    } catch {
      // fall through
    }
    updateRule(idx, { then: { ...rule.then, body: `${current}${tag.template}` } })
  }

  const defaultRuleIdx = draft.conditionals.length > 0 ? draft.conditionals.length - 1 : 0
  const defaultRule = draft.conditionals[defaultRuleIdx]

  // Full-width List View
  if (!selectedId) {
    return (
      <div className="h-full overflow-y-auto p-6 md:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Endpoints</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                All routes mount live under <code className="text-foreground">/services/*</code> with zero restarts.
              </p>
            </div>
            {canEdit && types.length > 0 && (
              <Button onClick={() => setSelectedId('pick')}>
                <Plus className="h-4 w-4" /> New Endpoint
              </Button>
            )}
          </div>

          {types.length === 0 ? (
            <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
              <Database className="h-8 w-8 mx-auto text-primary/80" />
              <div className="font-semibold text-base">Create a Type before adding endpoints</div>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Every endpoint in JumbaLiar—both mocks and proxies—is built around a Type. Add your first Type (or map one from example JSON) to unlock endpoints.
              </p>
              {onGoToTypes && (
                <div className="pt-1">
                  <Button onClick={onGoToTypes}>
                    Go to Types <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              {endpoints.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
                    <Input
                      className="pl-9"
                      placeholder="Search paths, methods, or mode..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Tabs value={modeFilter} onValueChange={(v) => setModeFilter(v as 'all' | 'mock' | 'proxy')}>
                      <TabsList className="h-8">
                        <TabsTrigger value="all" className="text-xs px-2.5">All</TabsTrigger>
                        <TabsTrigger value="mock" className="text-xs px-2.5">Mock</TabsTrigger>
                        <TabsTrigger value="proxy" className="text-xs px-2.5">Proxy</TabsTrigger>
                      </TabsList>
                    </Tabs>
                    <Select value={typeFilter} onValueChange={setTypeFilter}>
                      <SelectTrigger className="h-8 w-44 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All types</SelectItem>
                        {types.map((t) => (
                          <SelectItem key={t.id} value={t.id} className="font-mono text-xs">
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={methodFilter} onValueChange={setMethodFilter}>
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All methods</SelectItem>
                        <SelectItem value="GET" className="font-mono">GET</SelectItem>
                        <SelectItem value="POST" className="font-mono">POST</SelectItem>
                        <SelectItem value="PUT" className="font-mono">PUT</SelectItem>
                        <SelectItem value="PATCH" className="font-mono">PATCH</SelectItem>
                        <SelectItem value="DELETE" className="font-mono">DELETE</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {filtered.length === 0 ? (
                <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
                  <Braces className="h-8 w-8 mx-auto text-primary/80" />
                  <div className="font-semibold text-base">No endpoints yet</div>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Create a mock JSON endpoint, wire up Type CRUD, or proxy a route to an upstream Application.
                  </p>
                  {canEdit && (
                    <div className="pt-1">
                      <Button onClick={() => setSelectedId('pick')}>
                        <Plus className="h-4 w-4" /> Create your first Endpoint
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <Card className="py-0 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-24">Method</TableHead>
                        <TableHead>Route</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Mode</TableHead>
                        <TableHead className="w-20 text-center">Active</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((ep) => (
                        <TableRow key={ep.id} onClick={() => selectEndpoint(ep)} className="cursor-pointer">
                          <TableCell>
                            <Badge variant="outline" className={cn('font-mono text-[11px] w-16 justify-center', methodBadgeClass(ep.method))}>
                              {ep.method}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-mono text-sm font-medium">/services{ep.path}</div>
                            {ep.summary && <div className="text-xs text-muted-foreground">{ep.summary}</div>}
                          </TableCell>
                          <TableCell>
                            {ep.typeId && typeNameById.get(ep.typeId) ? (
                              <Badge variant="secondary" className="font-mono">
                                {typeNameById.get(ep.typeId)}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                ep.mode === 'proxy'
                                  ? 'bg-bayou/10 text-bayou border-bayou/25'
                                  : 'bg-primary/10 text-primary border-primary/25'
                              }
                            >
                              {ep.mode === 'proxy' ? 'Proxy' : 'Mock'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-center">
                              <Switch
                                checked={ep.enabled}
                                disabled={!canEdit}
                                onCheckedChange={(next) => handleToggleEnabled(ep, next)}
                              />
                            </div>
                          </TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => {
                                      navigator.clipboard.writeText(`${window.location.origin}/services${ep.path}`)
                                      toast.success('Endpoint URL copied.')
                                    }}
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Copy full URL</TooltipContent>
                              </Tooltip>
                              {canEdit && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button variant="ghost" size="icon-sm" onClick={() => handleDuplicateEndpoint(ep)}>
                                      <CopyPlus className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Duplicate endpoint</TooltipContent>
                                </Tooltip>
                              )}
                              {canEdit && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      onClick={() => handleDelete(ep.id)}
                                      className="text-destructive hover:text-destructive"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Delete endpoint</TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    )
  }

  // Preset picker or Full-width Editor
  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      {selectedId === 'pick' ? (
        <div className="max-w-5xl mx-auto space-y-6">
          <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>
            <ArrowLeft className="h-4 w-4" /> Back to Endpoints
          </Button>

          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight">What kind of endpoint do you want to create?</h2>
            <p className="text-sm text-muted-foreground">
              Pick a starting point—you can opt into conditional rules, Valibot validation, mock auth, or latency simulation later.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card
              onClick={() => canEdit && openGenericCrudDialog()}
              className="cursor-pointer hover:border-okra/60 transition-colors"
            >
              <CardHeader>
                <div className="h-10 w-10 rounded-lg bg-okra/10 text-okra flex items-center justify-center mb-2">
                  <Layers className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm">Generic CRUD</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  Pick a Type and auto-generate <code className="text-foreground">GET</code>,{' '}
                  <code className="text-foreground">GET /:id</code>, <code className="text-foreground">POST</code>,{' '}
                  <code className="text-foreground">PUT /:id</code>, and <code className="text-foreground">DELETE /:id</code> wired to its stored data.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card
              onClick={() => canEdit && startPreset('static')}
              className="cursor-pointer hover:border-primary/60 transition-colors"
            >
              <CardHeader>
                <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-2">
                  <Braces className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm">Custom Mock Endpoint</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  Build a single mock route—return static JSON with <code className="text-foreground">{'{{params.id}}'}</code> tags, query/mutate a Type&apos;s data, or add If → Then rules.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card
              onClick={() => canEdit && startPreset('proxy')}
              className="cursor-pointer hover:border-bayou/60 transition-colors"
            >
              <CardHeader>
                <div className="h-10 w-10 rounded-lg bg-bayou/10 text-bayou flex items-center justify-center mb-2">
                  <ArrowRightLeft className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm">Proxy to Upstream App</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  Forward requests on this route straight to a real service registered under Applications, with full Traffic Inspector visibility.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      ) : (
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Header & Save Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>
                <ArrowLeft className="h-4 w-4" /> Endpoints
              </Button>
              <span className="text-muted-foreground">/</span>
              <h2 className="text-base font-semibold font-mono">
                {selectedId === 'new' ? 'New Endpoint' : `/services${draft.path}`}
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch
                  id="ep-enabled"
                  checked={draft.enabled}
                  onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
                  disabled={!canEdit}
                />
                <Label htmlFor="ep-enabled" className="text-xs cursor-pointer">
                  {draft.enabled ? 'Active' : 'Paused'}
                </Label>
              </div>
              {selectedId !== 'new' && (
                <Button variant="outline" size="sm" onClick={handleQuickTest}>
                  <Play className="h-3.5 w-3.5 text-okra" /> Test
                </Button>
              )}
              {canEdit && selectedId !== 'new' && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleDelete()}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {/* Step 1: Route & Type */}
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle className="text-sm">1. Route &amp; Type</CardTitle>
                <CardDescription className="text-xs">
                  Choose the HTTP method, path (use <code className="text-foreground">:param</code> for path params), and Type.
                </CardDescription>
              </div>
              <Tabs
                value={draft.mode}
                onValueChange={(val) => canEdit && setDraft({ ...draft, mode: val as 'mock' | 'proxy' })}
              >
                <TabsList>
                  <TabsTrigger value="mock">Mock</TabsTrigger>
                  <TabsTrigger value="proxy">Proxy</TabsTrigger>
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-3 space-y-1.5">
                  <Label>Method</Label>
                  <Select
                    value={draft.method}
                    disabled={!canEdit}
                    onValueChange={(val) => setDraft({ ...draft, method: val as HttpMethod })}
                  >
                    <SelectTrigger className="w-full font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as HttpMethod[]).map((m) => (
                        <SelectItem key={m} value={m} className="font-mono">
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-9 space-y-1.5">
                  <Label>Path</Label>
                  <div className="flex items-center">
                    <span className="h-9 px-3 inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted text-xs font-mono text-muted-foreground">
                      /services
                    </span>
                    <Input
                      className="rounded-l-none font-mono"
                      value={draft.path}
                      disabled={!canEdit}
                      onChange={(e) => setDraft({ ...draft, path: e.target.value })}
                      placeholder="/orders/:id"
                    />
                  </div>
                </div>
                <div className="col-span-12 space-y-1.5">
                  <Label>Description (optional)</Label>
                  <Input
                    value={draft.summary}
                    disabled={!canEdit}
                    onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                    placeholder="Shown in Scalar & Swagger docs"
                  />
                </div>
              </div>

              <Separator />

              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[240px] space-y-1.5">
                  <Label>Type / Data Shape (used for both Mock &amp; Proxy)</Label>
                  <Select
                    value={draft.typeId || ''}
                    disabled={!canEdit}
                    onValueChange={(val) => setDraft({ ...draft, typeId: val || null })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select a Type..." />
                    </SelectTrigger>
                    <SelectContent>
                      {types.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} ({t.fields.length} fields · {t.recordCount} records)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {canEdit && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowInlineTypeMapper(true)}>
                    <Braces className="h-3.5 w-3.5 text-primary" /> Map new Type from JSON
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span>Available tags:</span>
                {contextTags.map((t) => (
                  <span
                    key={t.label}
                    className={cn('px-2 py-0.5 rounded-full border font-mono text-[11px]', tagPillColor(t.category))}
                  >
                    {t.label}
                  </span>
                ))}
                {pathParams.length === 0 && (
                  <span className="text-[11px] opacity-75">(add /:id to path for path param tags)</span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Step 2: Proxy or Default Mock Response */}
          {draft.mode === 'proxy' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">2. Upstream Proxy Source</CardTitle>
                <CardDescription className="text-xs">
                  Select which Application receives requests matching this route.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Target Application</Label>
                  <Select
                    value={draft.proxyAppId || ''}
                    disabled={!canEdit}
                    onValueChange={(val) => setDraft({ ...draft, proxyAppId: val || null })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose an Application..." />
                    </SelectTrigger>
                    <SelectContent>
                      {applications.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.baseUrl || 'no base URL'})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Upstream path rewrite (optional)</Label>
                  <Input
                    className="font-mono"
                    value={draft.proxyPathRewrite}
                    disabled={!canEdit}
                    onChange={(e) => setDraft({ ...draft, proxyPathRewrite: e.target.value })}
                    placeholder="Same as route path by default"
                  />
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">2. Default Response</CardTitle>
                  <CardDescription className="text-xs">
                    What this endpoint returns by default. Click any tag pill to insert dynamic request values.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {defaultRule && (
                    <>
                      <div className="grid grid-cols-12 gap-3">
                        <div className="col-span-9 space-y-1.5">
                          <Label>Action</Label>
                          <Select
                            value={defaultRule.then.type}
                            disabled={!canEdit}
                            onValueChange={(val) =>
                              updateRule(defaultRuleIdx, {
                                then: { ...defaultRule.then, type: val as ConditionalRule['then']['type'] },
                              })
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="returnStaticJson">Return static JSON</SelectItem>
                              <SelectItem value="returnAllRecords">Return all records from linked Type</SelectItem>
                              <SelectItem value="returnRecordByKey">Find record in linked Type by field</SelectItem>
                              <SelectItem value="returnRecordByIndex">Return record by index</SelectItem>
                              <SelectItem value="returnRecordsByQuery">Filter records by query params / body</SelectItem>
                              <SelectItem value="createRecord">Create record in linked Type</SelectItem>
                              <SelectItem value="updateRecord">Update record in linked Type (:id)</SelectItem>
                              <SelectItem value="deleteRecord">Delete record in linked Type (:id)</SelectItem>
                              <SelectItem value="returnError">Return custom error</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-3 space-y-1.5">
                          <Label>HTTP Status</Label>
                          <Input
                            type="number"
                            value={defaultRule.then.status ?? 200}
                            disabled={!canEdit}
                            onChange={(e) =>
                              updateRule(defaultRuleIdx, {
                                then: { ...defaultRule.then, status: Number(e.target.value) || 200 },
                              })
                            }
                          />
                        </div>
                      </div>

                      {defaultRule.then.type === 'returnRecordByKey' && (
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label>Record field to match</Label>
                            <Input
                              className="font-mono text-xs"
                              value={defaultRule.then.key || 'id'}
                              disabled={!canEdit}
                              onChange={(e) =>
                                updateRule(defaultRuleIdx, { then: { ...defaultRule.then, key: e.target.value } })
                              }
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label>Match against (click a tag or type value)</Label>
                            <Input
                              className="font-mono text-xs"
                              value={defaultRule.then.value || ':id'}
                              disabled={!canEdit}
                              onChange={(e) =>
                                updateRule(defaultRuleIdx, { then: { ...defaultRule.then, value: e.target.value } })
                              }
                            />
                            <div className="flex flex-wrap gap-1 pt-1">
                              {contextTags.map((tag) => (
                                <button
                                  key={tag.label}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() =>
                                    updateRule(defaultRuleIdx, { then: { ...defaultRule.then, value: tag.template } })
                                  }
                                  className={cn(
                                    'px-1.5 py-0.5 rounded border font-mono text-[10px] cursor-pointer transition-colors',
                                    tagPillColor(tag.category)
                                  )}
                                >
                                  {tag.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {(defaultRule.then.type === 'returnStaticJson' || defaultRule.then.type === 'returnError') && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label>Response JSON</Label>
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[11px] text-muted-foreground mr-1">Insert tag:</span>
                              {contextTags.map((tag) => (
                                <button
                                  key={tag.label}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => insertTagIntoRuleBody(defaultRuleIdx, tag)}
                                  className={cn(
                                    'px-2 py-0.5 rounded-full border font-mono text-[11px] cursor-pointer transition-colors',
                                    tagPillColor(tag.category)
                                  )}
                                >
                                  + {tag.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <Textarea
                            className="font-mono text-xs min-h-[120px]"
                            value={defaultRule.then.body || ''}
                            disabled={!canEdit}
                            onChange={(e) =>
                              updateRule(defaultRuleIdx, { then: { ...defaultRule.then, body: e.target.value } })
                            }
                            placeholder='{"ok": true}'
                          />
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Step 3: Opt-in Capabilities */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Optional features:</span>
                  {!showRules && (
                    <Button variant="outline" size="sm" onClick={addConditionalRule} disabled={!canEdit}>
                      <GitBranch className="h-3.5 w-3.5 text-primary" /> + Conditional rules
                    </Button>
                  )}
                  {!draft.validatePayload && draft.typeId && ['POST', 'PUT', 'PATCH'].includes(draft.method) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canEdit}
                      onClick={() => setDraft({ ...draft, validatePayload: true })}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-okra" /> + Validate body (Valibot)
                    </Button>
                  )}
                  {!showAuth && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canEdit}
                      onClick={() => {
                        setShowAuth(true)
                        setDraft({ ...draft, mockAuth: { type: 'bearer', token: '' } })
                      }}
                    >
                      <Shield className="h-3.5 w-3.5 text-saffron" /> + Require mock auth
                    </Button>
                  )}
                  {!showChaos && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canEdit}
                      onClick={() => {
                        setShowChaos(true)
                        setDraft({ ...draft, latency: { delayMs: 250, jitterMs: 0, failureRate: 0, failureStatus: 500 } })
                      }}
                    >
                      <Zap className="h-3.5 w-3.5 text-destructive" /> + Simulate latency / errors
                    </Button>
                  )}
                </div>

                {draft.validatePayload && draft.typeId && (
                  <Card className="border-okra/30 bg-okra/5 py-3">
                    <CardContent className="px-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-xs">
                        <ShieldCheck className="h-4 w-4 text-okra shrink-0" />
                        <span>
                          <strong>Valibot validation enabled</strong> — incoming request bodies must match{' '}
                          <code className="font-mono">{linkedType?.name}</code> or return HTTP 422.
                        </span>
                      </div>
                      {canEdit && (
                        <Button variant="ghost" size="sm" onClick={() => setDraft({ ...draft, validatePayload: false })}>
                          <X className="h-3.5 w-3.5" /> Disable
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                )}

                {showRules && (
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0">
                      <div>
                        <CardTitle className="text-sm flex items-center gap-2">
                          <GitBranch className="h-4 w-4 text-primary" /> Conditional Rules (If → Then)
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Checked top to bottom before your default response. Click any tag pill to build a condition.
                        </CardDescription>
                      </div>
                      {canEdit && (
                        <Button variant="secondary" size="sm" onClick={addConditionalRule}>
                          <Plus className="h-3.5 w-3.5" /> Add rule
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {draft.conditionals.map((rule, idx) => {
                        const isDefault = idx === defaultRuleIdx && rule.if.type === '*'
                        if (isDefault) return null

                        return (
                          <div key={rule.id} className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-medium flex items-center gap-2 flex-wrap">
                                <Badge variant="secondary">Rule {idx + 1}</Badge>
                                <span className="text-muted-foreground">{summarizeRule(rule, linkedType?.name)}</span>
                              </div>
                              {canEdit && (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => removeRule(idx)}
                                  className="text-destructive hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-muted-foreground">IF</span>
                              {contextTags.map((tag) => {
                                const active = rule.if.type === tag.ifType && rule.if.key === tag.key
                                return (
                                  <button
                                    key={tag.label}
                                    type="button"
                                    disabled={!canEdit}
                                    onClick={() => applyTagToRuleIf(idx, tag)}
                                    className={cn(
                                      'px-2 py-0.5 rounded-full border font-mono text-[11px] cursor-pointer transition-all',
                                      active
                                        ? 'ring-2 ring-primary/50 font-semibold ' + tagPillColor(tag.category)
                                        : tagPillColor(tag.category)
                                    )}
                                  >
                                    {tag.label}
                                  </button>
                                )
                              })}
                            </div>

                            <div className="grid grid-cols-12 gap-2 items-center">
                              <div className="col-span-4">
                                <Input
                                  className="h-8 font-mono text-xs"
                                  value={rule.if.key || ''}
                                  disabled={!canEdit || rule.if.type === '*'}
                                  onChange={(e) => updateRule(idx, { if: { ...rule.if, key: e.target.value } })}
                                  placeholder="Key name"
                                />
                              </div>
                              <div className="col-span-3">
                                <Select
                                  value={rule.if.operator || 'eq'}
                                  disabled={!canEdit}
                                  onValueChange={(val) =>
                                    updateRule(idx, {
                                      if: { ...rule.if, operator: val as ConditionalRule['if']['operator'] },
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs w-full">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="eq">equals</SelectItem>
                                    <SelectItem value="neq">does not equal</SelectItem>
                                    <SelectItem value="contains">contains</SelectItem>
                                    <SelectItem value="exists">is present</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="col-span-5">
                                {rule.if.operator === 'exists' ? (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <span className="block">
                                        <Input
                                          className="h-8 font-mono text-xs"
                                          value=""
                                          disabled
                                          placeholder="Not needed for 'is present'"
                                        />
                                      </span>
                                    </TooltipTrigger>
                                    <TooltipContent>No expected value is needed when checking if a field is present</TooltipContent>
                                  </Tooltip>
                                ) : (
                                  <Input
                                    className="h-8 font-mono text-xs"
                                    value={rule.if.value || ''}
                                    disabled={!canEdit}
                                    onChange={(e) => updateRule(idx, { if: { ...rule.if, value: e.target.value } })}
                                    placeholder="Expected value..."
                                  />
                                )}
                              </div>
                            </div>

                            <Separator />

                            <div className="space-y-2.5">
                              <div className="flex items-center gap-2">
                                <ArrowRight className="h-3.5 w-3.5 text-primary shrink-0" />
                                <span className="text-[11px] font-semibold text-muted-foreground">THEN</span>
                                <Select
                                  value={rule.then.type}
                                  disabled={!canEdit}
                                  onValueChange={(val) =>
                                    updateRule(idx, {
                                      then: { ...rule.then, type: val as ConditionalRule['then']['type'] },
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs flex-1">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="returnStaticJson">Return static JSON</SelectItem>
                                    <SelectItem value="returnError">Return error status</SelectItem>
                                    <SelectItem value="returnAllRecords">Return all linked Type records</SelectItem>
                                    <SelectItem value="returnRecordByKey">Find linked Type record by field</SelectItem>
                                    <SelectItem value="createRecord">Create linked Type record</SelectItem>
                                  </SelectContent>
                                </Select>
                                <Input
                                  type="number"
                                  className="h-8 w-20 text-xs font-mono"
                                  value={rule.then.status ?? 200}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    updateRule(idx, {
                                      then: { ...rule.then, status: Number(e.target.value) || 200 },
                                    })
                                  }
                                />
                              </div>

                              {(rule.then.type === 'returnStaticJson' || rule.then.type === 'returnError') && (
                                <Textarea
                                  className="font-mono text-xs min-h-[72px]"
                                  value={rule.then.body || ''}
                                  disabled={!canEdit}
                                  onChange={(e) =>
                                    updateRule(idx, { then: { ...rule.then, body: e.target.value } })
                                  }
                                  placeholder='{"error": "Custom response"}'
                                />
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </CardContent>
                  </Card>
                )}

                {showAuth && (
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Shield className="h-4 w-4 text-saffron" /> Simulated Mock Auth
                      </CardTitle>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowAuth(false)
                            setDraft({ ...draft, mockAuth: { type: 'none' } })
                          }}
                        >
                          <X className="h-3.5 w-3.5" /> Remove
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>Auth scheme</Label>
                        <Select
                          value={draft.mockAuth.type}
                          disabled={!canEdit}
                          onValueChange={(val) =>
                            setDraft({
                              ...draft,
                              mockAuth: { ...draft.mockAuth, type: val as EndpointModel['mockAuth']['type'] },
                            })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bearer">Bearer Token</SelectItem>
                            <SelectItem value="apiKey">API Key Header</SelectItem>
                            <SelectItem value="basic">Basic Auth</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {draft.mockAuth.type === 'apiKey' && (
                        <div className="space-y-1.5">
                          <Label>Header name</Label>
                          <Input
                            className="font-mono text-xs"
                            value={draft.mockAuth.headerName || 'X-API-Key'}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setDraft({ ...draft, mockAuth: { ...draft.mockAuth, headerName: e.target.value } })
                            }
                          />
                        </div>
                      )}
                      {(draft.mockAuth.type === 'bearer' || draft.mockAuth.type === 'apiKey') && (
                        <div className="md:col-span-2 space-y-1.5">
                          <Label>Expected token (optional — leave empty to accept any non-empty value)</Label>
                          <Input
                            className="font-mono text-xs"
                            value={draft.mockAuth.token || ''}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setDraft({ ...draft, mockAuth: { ...draft.mockAuth, token: e.target.value } })
                            }
                          />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {showChaos && (
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Zap className="h-4 w-4 text-destructive" /> Latency &amp; Error Simulation
                      </CardTitle>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowChaos(false)
                            setDraft({
                              ...draft,
                              latency: { delayMs: 0, jitterMs: 0, failureRate: 0, failureStatus: 500 },
                            })
                          }}
                        >
                          <X className="h-3.5 w-3.5" /> Remove
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="space-y-1.5">
                        <Label>Delay (ms)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={draft.latency.delayMs ?? 0}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setDraft({ ...draft, latency: { ...draft.latency, delayMs: Number(e.target.value) || 0 } })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Jitter (ms)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={draft.latency.jitterMs ?? 0}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setDraft({ ...draft, latency: { ...draft.latency, jitterMs: Number(e.target.value) || 0 } })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Failure rate (%)</Label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={draft.latency.failureRate ?? 0}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              latency: { ...draft.latency, failureRate: Number(e.target.value) || 0 },
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Error status</Label>
                        <Input
                          type="number"
                          min={400}
                          max={599}
                          value={draft.latency.failureStatus ?? 500}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              latency: { ...draft.latency, failureStatus: Number(e.target.value) || 500 },
                            })
                          }
                        />
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </>
          )}

          {canEdit && (
            <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
              <Button variant="ghost" onClick={() => setSelectedId(null)}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : selectedId === 'new' ? 'Create endpoint' : 'Save changes'}
              </Button>
            </div>
          )}

          {testResult && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-saffron" /> Test Response
                </CardTitle>
                <span className="font-mono text-xs text-muted-foreground">
                  HTTP {testResult.status} · {testResult.ms}ms
                </span>
              </CardHeader>
              <CardContent>
                <pre className="text-xs font-mono overflow-x-auto max-h-60 p-3 rounded-lg bg-muted/50 border border-border">
                  {testResult.body}
                </pre>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Generic CRUD Generator Dialog */}
      <Dialog open={showCrudDialog && canEdit} onOpenChange={setShowCrudDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Generate Generic CRUD Endpoints</DialogTitle>
            <DialogDescription>
              Auto-create standard Create, Read, Update, and Delete routes backed by a Type&apos;s stored records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={crudTypeId}
                onValueChange={(val) => {
                  setCrudTypeId(val)
                  const found = types.find((t) => t.id === val)
                  if (found) setCrudBasePath(`/${found.name.toLowerCase()}`)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a Type..." />
                </SelectTrigger>
                <SelectContent>
                  {types.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.recordCount} records)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Base path</Label>
              <div className="flex items-center">
                <span className="h-9 px-3 inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted text-xs font-mono text-muted-foreground">
                  /services
                </span>
                <Input
                  className="rounded-l-none font-mono"
                  value={crudBasePath}
                  onChange={(e) => setCrudBasePath(e.target.value)}
                  placeholder="/orders"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Endpoints to generate</Label>
              <div className="rounded-lg border border-border divide-y divide-border text-xs">
                {(
                  [
                    { key: 'list', method: 'GET', suffix: '', desc: 'List all records' },
                    { key: 'getOne', method: 'GET', suffix: '/:id', desc: 'Get single record by ID' },
                    { key: 'create', method: 'POST', suffix: '', desc: 'Create new record' },
                    { key: 'update', method: 'PUT', suffix: '/:id', desc: 'Update record by ID' },
                    { key: 'remove', method: 'DELETE', suffix: '/:id', desc: 'Delete record by ID' },
                  ] as const
                ).map((item) => (
                  <div key={item.key} className="px-3 py-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Badge variant="outline" className={cn('font-mono text-[10px] w-14 justify-center', methodBadgeClass(item.method))}>
                        {item.method}
                      </Badge>
                      <span className="font-mono truncate">
                        /services/{crudBasePath.replace(/^\/+|\/+$/g, '')}
                        {item.suffix}
                      </span>
                    </div>
                    <Switch
                      checked={crudOps[item.key]}
                      onCheckedChange={(checked) => setCrudOps((prev) => ({ ...prev, [item.key]: checked }))}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch id="crud-valibot" checked={crudValidate} onCheckedChange={setCrudValidate} />
              <Label htmlFor="crud-valibot" className="text-xs font-normal cursor-pointer">
                Validate POST &amp; PUT payloads against Type schema with Valibot
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowCrudDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleGenerateCrud} disabled={crudBusy}>
              <Layers className="h-3.5 w-3.5" /> {crudBusy ? 'Generating...' : 'Generate CRUD endpoints'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Map new Type from Example JSON Dialog */}
      <Dialog open={showInlineTypeMapper && canEdit} onOpenChange={setShowInlineTypeMapper}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Map new Type from example JSON</DialogTitle>
            <DialogDescription>
              Paste any example JSON object—JumbaLiar will create a reusable Type and link it to this endpoint (works for both Mock and Proxy).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Type name</Label>
              <Input
                autoFocus
                className="font-mono"
                value={inlineTypeName}
                onChange={(e) => setInlineTypeName(e.target.value)}
                placeholder="e.g. Order"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Example JSON</Label>
              <Textarea
                className="font-mono text-xs min-h-[160px]"
                value={inlineExampleJson}
                onChange={(e) => setInlineExampleJson(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowInlineTypeMapper(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateTypeFromExample}>
              <Sparkles className="h-3.5 w-3.5" /> Map &amp; link Type
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
