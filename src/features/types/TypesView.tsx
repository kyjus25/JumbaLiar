import React, { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Braces, Database, Lock, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, type TypeFieldDef, type TypeModel } from '@/lib/api'
import { queryClient, queryKeys, useTypeRecords } from '@/lib/queries'
import { inferFieldsFromExampleJson } from '@/lib/infer-type'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface TypesViewProps {
  types: TypeModel[]
  canEdit: boolean
  onRefresh: () => Promise<void>
  onCreateEndpointForType?: (typeId: string) => void
  selectedIdFromRoute?: string | 'new' | null
  onSelectId?: (id: string | 'new' | null) => void
}

const AUDITED_FIELDS: Array<{ name: string; type: string; note: string }> = [
  { name: 'id', type: 'uuid (v4)', note: 'Auto-generated UUIDv4 primary key' },
  { name: 'createdOn', type: 'number (epoch ms)', note: 'Epoch ms set on create' },
  { name: 'createdBy', type: 'string', note: 'Actor who created the record' },
  { name: 'updatedOn', type: 'number (epoch ms)', note: 'Epoch ms updated on edit' },
  { name: 'updatedBy', type: 'string', note: 'Actor who last updated the record' },
  { name: 'versionId', type: 'uuid (v4)', note: 'New UUIDv4 generated on every update' },
]

export function TypesView({
  types,
  canEdit,
  onRefresh,
  onCreateEndpointForType,
  selectedIdFromRoute = null,
  onSelectId,
}: TypesViewProps) {
  const [localSelectedId, setLocalSelectedId] = useState<string | 'new' | null>(selectedIdFromRoute)
  const selectedId = onSelectId ? selectedIdFromRoute : localSelectedId
  const setSelectedId = (id: string | 'new' | null) => {
    setLocalSelectedId(id)
    onSelectId?.(id)
  }

  const [tab, setTab] = useState<string>('schema')
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [fields, setFields] = useState<TypeFieldDef[]>([])
  const { data: records = [] } = useTypeRecords(selectedId)
  const [seedCount, setSeedCount] = useState(8)
  const [newRecordJson, setNewRecordJson] = useState('{\n  \n}')
  const [showAddRecordDialog, setShowAddRecordDialog] = useState(false)
  const [showPasteJson, setShowPasteJson] = useState(false)
  const [exampleJson, setExampleJson] = useState(
    '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com",\n  "active": true,\n  "score": 98\n}'
  )

  useEffect(() => {
    if (selectedId === 'new') {
      setName('')
      setDescription('')
      setFields([{ name: '', type: 'string', required: true }])
      setTab('schema')
    } else if (selectedId) {
      const found = types.find((t) => t.id === selectedId)
      if (found) {
        setName(found.name)
        setDescription(found.description)
        setFields(structuredClone(found.fields))
      }
    }
  }, [selectedId, types])

  const filtered = types.filter((t) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)
  })

  function openType(t: TypeModel) {
    setSelectedId(t.id)
    setTab('schema')
    setName(t.name)
    setDescription(t.description)
    setFields(structuredClone(t.fields))
    setShowPasteJson(false)
  }

  function startNew() {
    setSelectedId('new')
    setTab('schema')
    setName('')
    setDescription('')
    setFields([{ name: '', type: 'string', required: true }])
    setShowPasteJson(false)
  }

  function handleInferFromJson() {
    try {
      const inferred = inferFieldsFromExampleJson(exampleJson)
      setFields(inferred)
      setShowPasteJson(false)
      toast.success(`Mapped ${inferred.length} fields from your example JSON.`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON object')
    }
  }

  async function handleSave() {
    if (!canEdit) return
    if (!name.trim()) {
      toast.error('Give this Type a name (e.g. User or Order).')
      return
    }
    const cleanFields = fields.filter((f) => f.name.trim().length > 0)
    try {
      if (selectedId === 'new') {
        const created = await api.types.create({ name, description, fields: cleanFields })
        await onRefresh()
        setSelectedId(created.id)
        setFields(cleanFields)
        toast.success(`Created Type "${created.name}". Now you can create endpoints based on it.`)
      } else if (selectedId) {
        await api.types.update(selectedId, { name, description, fields: cleanFields })
        await onRefresh()
        setFields(cleanFields)
        toast.success('Type schema saved.')
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save Type')
    }
  }

  async function handleDelete(id: string) {
    if (!canEdit) return
    await api.types.remove(id)
    await onRefresh()
    toast.success('Type deleted.')
    if (selectedId === id) setSelectedId(null)
  }

  async function handleSeed(replace: boolean) {
    if (!canEdit || !selectedId || selectedId === 'new') return
    const res = await api.types.seed(selectedId, seedCount, replace)
    await queryClient.invalidateQueries({ queryKey: queryKeys.typeRecords(selectedId) })
    await onRefresh()
    toast.success(`Seeded ${res.seeded} realistic records with Faker.js.`)
  }

  async function handleAddRecord() {
    if (!canEdit || !selectedId || selectedId === 'new') return
    try {
      const parsed = JSON.parse(newRecordJson)
      await api.types.createRecord(selectedId, parsed)
      await queryClient.invalidateQueries({ queryKey: queryKeys.typeRecords(selectedId) })
      await onRefresh()
      setShowAddRecordDialog(false)
      setNewRecordJson('{\n  \n}')
      toast.success('Record added and broadcast to WebSocket / SSE watchers.')
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON')
    }
  }

  async function handleDeleteRecord(recordId: string) {
    if (!canEdit || !selectedId || selectedId === 'new') return
    await api.types.deleteRecord(selectedId, recordId)
    await queryClient.invalidateQueries({ queryKey: queryKeys.typeRecords(selectedId) })
    await onRefresh()
    toast.success('Record deleted.')
  }

  function addField() {
    setFields([...fields, { name: '', type: 'string', required: true }])
  }

  function updateField(idx: number, patch: Partial<TypeFieldDef>) {
    const copy = [...fields]
    copy[idx] = { ...copy[idx], ...patch }
    setFields(copy)
  }

  // Full-width List View
  if (!selectedId) {
    return (
      <div className="h-full overflow-y-auto p-6 md:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Types &amp; Data</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Start here: define your data shapes (or map from example JSON), then build Mock or Proxy endpoints from them.
              </p>
            </div>
            {canEdit && (
              <Button onClick={startNew}>
                <Plus className="h-4 w-4" /> New Type
              </Button>
            )}
          </div>

          {types.length > 0 && (
            <div className="relative max-w-sm">
              <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Filter types..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
              <Database className="h-8 w-8 mx-auto text-primary/80" />
              <div className="font-semibold text-base">No Types yet</div>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Define your first Type (or map one from example JSON)—JumbaLiar uses it for endpoint tags, Faker data seeding, Valibot validation, and OpenAPI 3.1 docs.
              </p>
              {canEdit && (
                <div className="pt-1">
                  <Button onClick={startNew}>
                    <Plus className="h-4 w-4" /> Create your first Type
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Card className="py-0 overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Fields</TableHead>
                    <TableHead>Records</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((t) => (
                    <TableRow key={t.id} onClick={() => openType(t)} className="cursor-pointer">
                      <TableCell className="font-mono font-medium">{t.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-md truncate">
                        {t.fields.map((f) => f.name).join(', ') || 'Audited fields only'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="font-mono">
                          {t.recordCount}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-2">
                          {onCreateEndpointForType && canEdit && (
                            <Button variant="outline" size="sm" onClick={() => onCreateEndpointForType(t.id)}>
                              Create endpoint <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => handleDelete(t.id)}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      </div>
    )
  }

  // Full-width Editor View
  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>
              <ArrowLeft className="h-4 w-4" /> Types
            </Button>
            <span className="text-muted-foreground">/</span>
            <h1 className="text-base font-semibold font-mono">{selectedId === 'new' ? 'New Type' : name}</h1>
          </div>

          <div className="flex items-center gap-2">
            {selectedId !== 'new' && onCreateEndpointForType && canEdit && (
              <Button variant="outline" size="sm" onClick={() => onCreateEndpointForType(selectedId)}>
                Create endpoint <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
            {canEdit && selectedId !== 'new' && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => handleDelete(selectedId)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="space-y-5">
          <TabsList>
            <TabsTrigger value="schema">Schema ({fields.length + AUDITED_FIELDS.length})</TabsTrigger>
            {selectedId === 'new' ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <TabsTrigger value="records" disabled>
                      Mock Data (0)
                    </TabsTrigger>
                  </span>
                </TooltipTrigger>
                <TooltipContent>Create and save this Type first to add or seed mock records</TooltipContent>
              </Tooltip>
            ) : (
              <TabsTrigger value="records">Mock Data ({records.length})</TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="schema" className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="type-name">Type name (PascalCase)</Label>
                <Input
                  id="type-name"
                  className="font-mono"
                  value={name}
                  disabled={!canEdit}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Order"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type-desc">Description (optional)</Label>
                <Input
                  id="type-desc"
                  value={description}
                  disabled={!canEdit}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Customer order record"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Fields</h3>
                  <p className="text-xs text-muted-foreground">
                    Define each property on this Type. Used for endpoint tags, Valibot validation, Faker seeding, and OpenAPI 3.1.
                  </p>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setShowPasteJson(true)}>
                      <Braces className="h-3.5 w-3.5 text-primary" /> Map from JSON
                    </Button>
                    <Button variant="secondary" size="sm" onClick={addField}>
                      <Plus className="h-3.5 w-3.5" /> Add field
                    </Button>
                  </div>
                )}
              </div>

              <Card className="py-0 overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[24%]">Field name</TableHead>
                      <TableHead className="w-[22%]">Type</TableHead>
                      <TableHead>Faker hint / Notes</TableHead>
                      <TableHead className="w-[12%] text-center">Required</TableHead>
                      <TableHead className="w-[60px] text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {AUDITED_FIELDS.map((af) => (
                      <TableRow key={af.name} className="bg-muted/30 hover:bg-muted/40">
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Lock className="h-3 w-3 opacity-60" />
                            {af.name}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{af.type}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{af.note}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline" className="text-[10px]">
                            Read-only
                          </Badge>
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ))}

                    {fields.map((field, idx) => (
                      <TableRow key={idx}>
                        <TableCell>
                          <Input
                            className="h-8 font-mono text-xs"
                            value={field.name}
                            disabled={!canEdit}
                            onChange={(e) => updateField(idx, { name: e.target.value })}
                            placeholder="fieldName"
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={field.type}
                            disabled={!canEdit}
                            onValueChange={(val) => updateField(idx, { type: val as TypeFieldDef['type'] })}
                          >
                            <SelectTrigger className="h-8 text-xs w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="string">string</SelectItem>
                              <SelectItem value="number">number</SelectItem>
                              <SelectItem value="boolean">boolean</SelectItem>
                              <SelectItem value="date">date (ISO)</SelectItem>
                              <SelectItem value="epochMs">epoch ms</SelectItem>
                              <SelectItem value="uuid">uuid</SelectItem>
                              <SelectItem value="email">email</SelectItem>
                              <SelectItem value="url">url</SelectItem>
                              <SelectItem value="enum">enum</SelectItem>
                              <SelectItem value="array">array</SelectItem>
                              <SelectItem value="object">object</SelectItem>
                              <SelectItem value="ref">ref (another Type)</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="h-8 font-mono text-xs"
                            value={field.fakerHint || ''}
                            disabled={!canEdit}
                            onChange={(e) => updateField(idx, { fakerHint: e.target.value || undefined })}
                            placeholder="e.g. person.fullName (optional)"
                          />
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex justify-center">
                            <Switch
                              checked={field.required !== false}
                              disabled={!canEdit}
                              onCheckedChange={(req) => updateField(idx, { required: req })}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setFields(fields.filter((_, i) => i !== idx))}
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </div>

            {canEdit && (
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
                <Button variant="ghost" onClick={() => setSelectedId(null)}>
                  Cancel
                </Button>
                <Button onClick={handleSave}>{selectedId === 'new' ? 'Create Type' : 'Save changes'}</Button>
              </div>
            )}
          </TabsContent>

          <TabsContent value="records" className="space-y-4">
            {canEdit && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button size="sm" onClick={() => setShowAddRecordDialog(true)}>
                  <Plus className="h-3.5 w-3.5" /> Add record
                </Button>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-saffron" />
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    className="w-16 h-8 text-xs"
                    value={seedCount}
                    onChange={(e) => setSeedCount(Number(e.target.value) || 5)}
                  />
                  <Button size="sm" variant="secondary" onClick={() => handleSeed(false)}>
                    Seed with Faker
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleSeed(true)}>
                    Replace all
                  </Button>
                </div>
              </div>
            )}

            {records.length === 0 ? (
              <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
                <Database className="h-8 w-8 mx-auto text-primary/80" />
                <div className="font-semibold text-base">No mock records yet</div>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Seed realistic fake data with Faker.js or insert a manual JSON record.
                </p>
                {canEdit && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <Button size="sm" onClick={() => handleSeed(false)}>
                      <Sparkles className="h-3.5 w-3.5" /> Seed {seedCount} records
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setShowAddRecordDialog(true)}>
                      <Plus className="h-3.5 w-3.5" /> Add manually
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {records.map((rec) => (
                  <Card key={rec.id} className="py-3">
                    <CardContent className="px-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-mono text-muted-foreground mb-1">id: {rec.id}</div>
                        <pre className="text-xs font-mono overflow-x-auto">{JSON.stringify(rec.data, null, 2)}</pre>
                      </div>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleDeleteRecord(rec.id)}
                          className="text-destructive hover:text-destructive shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={showPasteJson && canEdit} onOpenChange={setShowPasteJson}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Map fields from example JSON</DialogTitle>
            <DialogDescription>
              Paste a sample JSON object and JumbaLiar will infer each field&apos;s name and type.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            autoFocus
            className="font-mono text-xs min-h-[180px]"
            value={exampleJson}
            onChange={(e) => setExampleJson(e.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowPasteJson(false)}>
              Cancel
            </Button>
            <Button onClick={handleInferFromJson}>
              <Sparkles className="h-3.5 w-3.5" /> Map JSON to fields
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showAddRecordDialog && canEdit} onOpenChange={setShowAddRecordDialog}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add {name} record</DialogTitle>
            <DialogDescription>
              Insert a mock JSON record—changes broadcast immediately over WebSocket &amp; SSE.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            autoFocus
            className="font-mono text-xs min-h-[160px]"
            value={newRecordJson}
            onChange={(e) => setNewRecordJson(e.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowAddRecordDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddRecord}>
              <Plus className="h-3.5 w-3.5" /> Insert record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
