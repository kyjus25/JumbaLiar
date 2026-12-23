import React, { useState } from 'react'
import { Copy, Download, Lock, Mail, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { api, type RegistrationMode } from '@/lib/api'
import { queryClient, queryKeys, useAuthStatus } from '@/lib/queries'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const REGISTRATION_OPTIONS: Array<{
  value: RegistrationMode
  label: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  {
    value: 'closed',
    label: 'No registration allowed',
    description: 'Only existing accounts can sign in. Invites and public sign-up are disabled.',
    icon: Lock,
  },
  {
    value: 'invite_only',
    label: 'Invite-only',
    description: 'Admins generate one-time invite tokens for new teammates.',
    icon: Mail,
  },
  {
    value: 'open',
    label: 'Open registration',
    description: 'Anyone with access to this URL can register an Editor account.',
    icon: UserPlus,
  },
]

export function SettingsView() {
  const { data: authData } = useAuthStatus()
  const isAdmin = authData?.user?.role === 'admin'
  const registrationMode: RegistrationMode = authData?.registrationMode ?? 'invite_only'
  const [savingMode, setSavingMode] = useState(false)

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

  async function handleModeChange(next: RegistrationMode) {
    if (!isAdmin || next === registrationMode) return
    setSavingMode(true)
    try {
      const res = await api.settings.update({ registrationMode: next })
      queryClient.setQueryData(queryKeys.auth, (prev: typeof authData) =>
        prev ? { ...prev, registrationMode: res.registrationMode } : prev
      )
      const chosen = REGISTRATION_OPTIONS.find((o) => o.value === res.registrationMode)
      toast.success(`Registration policy set to "${chosen?.label}".`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update registration policy')
    } finally {
      setSavingMode(false)
    }
  }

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
            Configure registration policy, copy connection URLs, or export a snapshot of your workspace.
          </p>
        </div>

        {/* Registration Policy */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle className="text-sm">Registration Policy</CardTitle>
              <CardDescription className="text-xs">
                Control whether new users can register on the Sign In screen.
              </CardDescription>
            </div>
            {!isAdmin && <Badge variant="secondary">Admin only</Badge>}
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {REGISTRATION_OPTIONS.map((opt) => {
              const Icon = opt.icon
              const active = registrationMode === opt.value
              const button = (
                <button
                  key={opt.value}
                  type="button"
                  disabled={!isAdmin || savingMode}
                  onClick={() => handleModeChange(opt.value)}
                  className={cn(
                    'w-full text-left rounded-lg border p-3.5 space-y-1.5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                    active
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background/40 hover:bg-accent/50'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Icon className={cn('h-4 w-4', active ? 'text-primary' : 'text-muted-foreground')} />
                      <span>{opt.label}</span>
                    </div>
                    {active && <Badge className="text-[10px]">Active</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{opt.description}</p>
                </button>
              )

              if (!isAdmin) {
                return (
                  <Tooltip key={opt.value}>
                    <TooltipTrigger asChild>
                      <span className="block">{button}</span>
                    </TooltipTrigger>
                    <TooltipContent>Only Admin accounts can change the registration policy</TooltipContent>
                  </Tooltip>
                )
              }
              return button
            })}
          </CardContent>
        </Card>

        {/* Connection Endpoints */}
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

        {/* Workspace Backup */}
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
