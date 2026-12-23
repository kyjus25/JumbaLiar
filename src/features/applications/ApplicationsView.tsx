import React, { useState } from 'react'
import { Globe, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, type Application } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

interface ApplicationsViewProps {
  applications: Application[]
  canEdit: boolean
  onRefresh: () => Promise<void>
}

export function ApplicationsView({ applications, canEdit, onRefresh }: ApplicationsViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [colorHex, setColorHex] = useState('#ea580c')
  const [allowInsecureTls, setAllowInsecureTls] = useState(false)
  const [headersJson, setHeadersJson] = useState('{}')
  const [saving, setSaving] = useState(false)

  function openNew() {
    setEditingId(null)
    setName('')
    setBaseUrl('')
    setColorHex('#ea580c')
    setAllowInsecureTls(false)
    setHeadersJson('{}')
    setDialogOpen(true)
  }

  function openEdit(app: Application) {
    if (!canEdit) return
    setEditingId(app.id)
    setName(app.name)
    setBaseUrl(app.baseUrl)
    setColorHex(app.colorHex)
    setAllowInsecureTls(app.allowInsecureTls)
    setHeadersJson(JSON.stringify(app.defaultHeaders || {}, null, 2))
    setDialogOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const defaultHeaders = JSON.parse(headersJson || '{}')
      if (editingId) {
        await api.applications.update(editingId, { name, baseUrl, colorHex, allowInsecureTls, defaultHeaders })
        toast.success('Application updated.')
      } else {
        await api.applications.create({ name, baseUrl, colorHex, allowInsecureTls, defaultHeaders })
        toast.success('Application added.')
      }
      await onRefresh()
      setDialogOpen(false)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save application')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    await api.applications.remove(id)
    await onRefresh()
    toast.success('Application removed.')
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Applications</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Register upstream services here, then explicitly select them on any endpoint in Proxy mode.
            </p>
          </div>
          {canEdit && (
            <Button onClick={openNew}>
              <Plus className="h-4 w-4" /> New Application
            </Button>
          )}
        </div>

        {applications.length === 0 ? (
          <div className="w-full rounded-xl border border-dashed border-border bg-card p-12 text-center space-y-3">
            <Globe className="h-8 w-8 mx-auto text-primary/80" />
            <div className="font-semibold text-base">No applications yet</div>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Add an upstream service URL so you can proxy individual endpoints to it with full Traffic Inspector visibility.
            </p>
            {canEdit && (
              <div className="pt-1">
                <Button onClick={openNew}>
                  <Plus className="h-4 w-4" /> Add your first Application
                </Button>
              </div>
            )}
          </div>
        ) : (
          <Card className="py-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Application</TableHead>
                  <TableHead>Base URL</TableHead>
                  <TableHead>TLS</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applications.map((app) => (
                  <TableRow key={app.id} onClick={() => openEdit(app)} className="cursor-pointer">
                    <TableCell>
                      <div className="flex items-center gap-2.5 font-medium text-sm">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: app.colorHex }} />
                        {app.name}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {app.baseUrl || 'Not configured'}
                    </TableCell>
                    <TableCell>
                      {app.allowInsecureTls ? (
                        <Badge variant="outline" className="bg-saffron/10 text-saffron border-saffron/30">
                          <ShieldAlert className="h-3 w-3" /> Insecure TLS
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Verified</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleDelete(app.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Edit Application' : 'New Application'}</DialogTitle>
            <DialogDescription>Configure an upstream service that endpoints can proxy to.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-12 gap-3">
              <div className="col-span-9 space-y-1.5">
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Payments API" required autoFocus />
              </div>
              <div className="col-span-3 space-y-1.5">
                <Label>Color</Label>
                <input
                  type="color"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-transparent p-1 cursor-pointer"
                />
              </div>
              <div className="col-span-12 space-y-1.5">
                <Label>Upstream Base URL</Label>
                <Input
                  className="font-mono"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://staging-payments.internal"
                />
              </div>
              <div className="col-span-12 space-y-1.5">
                <Label>Default forwarded headers (JSON)</Label>
                <Textarea
                  className="font-mono text-xs min-h-[72px]"
                  value={headersJson}
                  onChange={(e) => setHeadersJson(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch id="tls-toggle" checked={allowInsecureTls} onCheckedChange={setAllowInsecureTls} />
              <Label htmlFor="tls-toggle" className="text-xs font-normal cursor-pointer">
                Allow self-signed / insecure TLS for this upstream only
              </Label>
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add Application'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
