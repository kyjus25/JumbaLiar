import React from 'react'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function SettingsView() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
  const wsOrigin = origin.replace(/^http/, 'ws')

  const endpoints = [
    { label: 'Mock & Proxy Base URL', value: `${origin}/services` },
    { label: 'WebSocket DTO Monitor', value: `${wsOrigin}/ws/dtoMonitor` },
    { label: 'SSE Data Change Feed', value: `${origin}/services/_sse` },
    { label: 'Live OpenAPI / Swagger JSON', value: `${origin}/services/swagger.json` },
    { label: 'Scalar API Reference', value: `${origin}/scalar-ui/` },
    { label: 'Swagger UI', value: `${origin}/swagger-ui/` },
  ]

  async function handleExport() {
    try {
      const res = await fetch('/_api/workspace/export', { credentials: 'include' })
      if (!res.ok) throw new Error('Export failed')
      const data = await res.json()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `jumbaliar-workspace-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Workspace exported as JSON.')
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Export failed')
    }
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Settings &amp; Connections</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Copy connection URLs for your frontend apps or export a full snapshot of your workspace.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Connection Endpoints</CardTitle>
            <CardDescription className="text-xs">
              Point your apps, API clients, or WebSocket monitors at these URLs.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {endpoints.map((ep) => (
              <div key={ep.label} className="py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-medium">{ep.label}</div>
                  <div className="font-mono text-xs text-muted-foreground truncate">{ep.value}</div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(ep.value)
                    toast.success(`${ep.label} copied.`)
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-sm">Workspace Backup</CardTitle>
              <CardDescription className="text-xs">
                Download all Applications, Types, and Endpoints as a portable JSON file.
              </CardDescription>
            </div>
            <Button variant="secondary" onClick={handleExport}>
              <Download className="h-4 w-4" /> Export JSON
            </Button>
          </CardHeader>
        </Card>
      </div>
    </div>
  )
}
