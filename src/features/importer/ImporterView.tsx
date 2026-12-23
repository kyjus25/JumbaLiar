import React, { useState } from 'react'
import { FileUp, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { methodBadgeClass } from '@/lib/utils'

interface ImporterViewProps {
  canEdit: boolean
  onRefresh: () => Promise<void>
}

export function ImporterView({ canEdit, onRefresh }: ImporterViewProps) {
  const [spec, setSpec] = useState('')
  const [seedCount, setSeedCount] = useState(5)
  const [preview, setPreview] = useState<{
    detectedVersion: string
    title: string
    version: string
    types: Array<{ name: string; fields: Array<{ name: string; type: string }> }>
    endpoints: Array<{ method: string; path: string; summary: string; typeName: string | null }>
  } | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setSpec(text)
    setPreview(null)
  }

  async function handlePreview() {
    setBusy(true)
    try {
      const res = await api.importer.preview(spec)
      setPreview(res.preview)
      toast.success(`Detected OpenAPI ${res.preview.detectedVersion} (${res.preview.types.length} types, ${res.preview.endpoints.length} endpoints).`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not parse spec')
    } finally {
      setBusy(false)
    }
  }

  async function handleCommit() {
    setBusy(true)
    try {
      const res = await api.importer.commit(spec, seedCount)
      await onRefresh()
      setPreview(null)
      toast.success(
        `Imported OpenAPI ${res.detectedVersion}: ${res.typesCreated} types, ${res.endpointsCreated} endpoints, ${res.recordsSeeded} Faker records.`
      )
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">OpenAPI Importer (v1, v2 &amp; v3)</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Upload or paste a Swagger 1.2 (v1), Swagger 2.0 (v2), or OpenAPI 3.0/3.1 (v3) spec in JSON or YAML to generate Types, Endpoints, and Faker seed data.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" asChild>
                <label className="cursor-pointer">
                  <FileUp className="h-4 w-4 text-primary" />
                  Load .json / .yaml file
                  <input type="file" accept=".json,.yaml,.yml" onChange={handleFile} className="hidden" />
                </label>
              </Button>

              <div className="flex items-center gap-2">
                <Label htmlFor="seed-count" className="text-xs">
                  Faker records per Type
                </Label>
                <Input
                  id="seed-count"
                  type="number"
                  min={0}
                  max={50}
                  className="w-20 h-8 text-xs"
                  value={seedCount}
                  onChange={(e) => setSeedCount(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <Textarea
              className="font-mono text-xs min-h-[220px]"
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              placeholder="Paste OpenAPI 3.1, Swagger 2.0, or Swagger 1.2 JSON/YAML here..."
            />

            <div className="flex items-center gap-2">
              {!spec.trim() || !canEdit ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex">
                      <Button variant="secondary" disabled>
                        Parse &amp; preview
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {!canEdit ? 'Viewer accounts cannot import specs' : 'Paste or load an OpenAPI v1, v2, or v3 spec first'}
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Button variant="secondary" onClick={handlePreview} disabled={busy}>
                  Parse &amp; preview
                </Button>
              )}
              {preview && canEdit && (
                <Button onClick={handleCommit} disabled={busy}>
                  <Sparkles className="h-4 w-4" /> Import into JumbaLiar
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {preview && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base">{preview.title}</CardTitle>
                <CardDescription className="text-xs">Spec version {preview.version}</CardDescription>
              </div>
              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/25">
                Detected OpenAPI {preview.detectedVersion}
              </Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">Types ({preview.types.length})</div>
                {preview.types.map((t) => (
                  <div key={t.name} className="rounded-lg border border-border bg-muted/30 p-2.5">
                    <div className="font-mono text-xs font-medium">{t.name}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {t.fields.map((f) => `${f.name}: ${f.type}`).join(', ') || 'No fields'}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-muted-foreground">Endpoints ({preview.endpoints.length})</div>
                {preview.endpoints.map((ep, i) => (
                  <div key={i} className="rounded-lg border border-border bg-muted/30 p-2.5 flex items-center gap-2">
                    <Badge variant="outline" className={methodBadgeClass(ep.method)}>
                      {ep.method}
                    </Badge>
                    <span className="font-mono text-xs truncate">/services{ep.path}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
