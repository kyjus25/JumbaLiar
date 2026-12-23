import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ChevronDown, ChevronUp, Copy, Pause, Play, RotateCw, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, type TrafficLog } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { buildCurl, cn, methodBadgeClass, statusBadgeClass } from '@/lib/utils'

interface TrafficDrawerProps {
  open: boolean
  onToggle: () => void
  canClear: boolean
}

export function TrafficDrawer({ open, onToggle, canClear }: TrafficDrawerProps) {
  const [logs, setLogs] = useState<TrafficLog[]>([])
  const [selected, setSelected] = useState<TrafficLog | null>(null)
  const [connected, setConnected] = useState(false)
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState<'all' | 'mock' | 'proxy' | 'errors'>('all')
  const [search, setSearch] = useState('')
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    api.traffic.list(80).then(setLogs).catch(() => {})

    const es = new EventSource('/_api/traffic/stream')
    es.addEventListener('connected', () => setConnected(true))
    es.addEventListener('traffic', (e) => {
      if (pausedRef.current) return
      try {
        const entry = JSON.parse((e as MessageEvent).data) as TrafficLog
        setLogs((prev) => [entry, ...prev].slice(0, 150))
      } catch {
        // ignore malformed event
      }
    })
    es.onerror = () => setConnected(false)

    return () => es.close()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return logs.filter((log) => {
      if (filter === 'mock' && log.mode !== 'mock') return false
      if (filter === 'proxy' && log.mode !== 'proxy') return false
      if (filter === 'errors' && log.status < 400) return false
      if (!q) return true
      return log.path.toLowerCase().includes(q) || log.method.toLowerCase().includes(q) || String(log.status).includes(q)
    })
  }, [logs, filter, search])

  async function handleClear() {
    await api.traffic.clear()
    setLogs([])
    setSelected(null)
    toast.success('Traffic log cleared.')
  }

  async function handleReplay(entry: TrafficLog) {
    try {
      const headers: Record<string, string> = {}
      if (entry.reqBody !== undefined && entry.method !== 'GET' && entry.method !== 'DELETE') {
        headers['content-type'] = 'application/json'
      }
      const res = await fetch(entry.path, {
        method: entry.method,
        headers,
        body:
          entry.reqBody !== undefined && entry.method !== 'GET' && entry.method !== 'DELETE'
            ? typeof entry.reqBody === 'string'
              ? entry.reqBody
              : JSON.stringify(entry.reqBody)
            : undefined,
      })
      toast.success(`Replayed ${entry.method} ${entry.path} → HTTP ${res.status}`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Replay failed')
    }
  }

  return (
    <div className={cn('border-t border-border bg-card flex flex-col transition-all', open ? 'h-80' : 'h-10')}>
      <div className="h-10 shrink-0 px-4 flex items-center justify-between gap-3 border-b border-border/60">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-2 text-xs font-medium cursor-pointer hover:text-primary shrink-0"
        >
          <Activity className="h-3.5 w-3.5 text-primary" />
          <span className="font-semibold">Live Traffic Inspector</span>
          <span
            className={cn(
              'inline-block h-2 w-2 rounded-full',
              paused ? 'bg-saffron' : connected ? 'bg-okra animate-pulse' : 'bg-muted-foreground/40'
            )}
          />
          <span className="text-muted-foreground font-mono">({filtered.length})</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>

        {open && (
          <div className="flex items-center gap-2 overflow-x-auto">
            <div className="relative w-40">
              <Search className="h-3 w-3 absolute left-2 top-2 text-muted-foreground" />
              <Input
                className="h-7 pl-6 text-[11px]"
                placeholder="Filter path..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Tabs value={filter} onValueChange={(v) => setFilter(v as 'all' | 'mock' | 'proxy' | 'errors')}>
              <TabsList className="h-7">
                <TabsTrigger value="all" className="text-[11px] px-2 h-6">All</TabsTrigger>
                <TabsTrigger value="mock" className="text-[11px] px-2 h-6">Mock</TabsTrigger>
                <TabsTrigger value="proxy" className="text-[11px] px-2 h-6">Proxy</TabsTrigger>
                <TabsTrigger value="errors" className="text-[11px] px-2 h-6">Errors</TabsTrigger>
              </TabsList>
            </Tabs>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant={paused ? 'secondary' : 'ghost'}
                  className="h-7 text-[11px] px-2"
                  onClick={() => setPaused((p) => !p)}
                >
                  {paused ? <Play className="h-3 w-3 text-okra" /> : <Pause className="h-3 w-3" />}
                  {paused ? 'Resume' : 'Pause'}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{paused ? 'Resume live traffic stream' : 'Pause incoming traffic updates'}</TooltipContent>
            </Tooltip>

            {selected && (
              <>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => handleReplay(selected)}
                    >
                      <RotateCw className="h-3 w-3" /> Replay
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Re-send this exact request</TooltipContent>
                </Tooltip>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => {
                    navigator.clipboard.writeText(buildCurl(selected))
                    toast.success('cURL copied to clipboard.')
                  }}
                >
                  <Copy className="h-3 w-3" /> Copy cURL
                </Button>
              </>
            )}

            {canClear && (
              <Button size="sm" variant="ghost" className="h-7 text-[11px] text-muted-foreground" onClick={handleClear}>
                <Trash2 className="h-3 w-3" /> Clear
              </Button>
            )}
          </div>
        )}
      </div>

      {open && (
        <div className="flex-1 min-h-0 flex">
          <div className="w-1/2 border-r border-border overflow-y-auto divide-y divide-border/50">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                {logs.length === 0 ? (
                  <>
                    Hit any <code className="text-foreground">/services/*</code> endpoint to watch live traffic stream here.
                  </>
                ) : (
                  'No traffic entries match your current filter.'
                )}
              </div>
            ) : (
              filtered.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => setSelected(log)}
                  className={cn(
                    'w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer hover:bg-muted/50',
                    selected?.id === log.id && 'bg-accent'
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge variant="outline" className={cn('font-mono text-[10px]', methodBadgeClass(log.method))}>
                      {log.method}
                    </Badge>
                    <Badge variant="outline" className={cn('font-mono text-[10px]', statusBadgeClass(log.status))}>
                      {log.status}
                    </Badge>
                    <span className="font-mono truncate">{log.path}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-muted-foreground font-mono">
                    <span className={log.mode === 'proxy' ? 'text-bayou' : 'text-primary'}>{log.mode}</span>
                    <span>{log.durationMs}ms</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="w-1/2 overflow-y-auto p-3 text-xs space-y-3 bg-background/50">
            {!selected ? (
              <div className="h-full flex items-center justify-center text-muted-foreground">
                Select a request to inspect headers, matched rule, and payload.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={methodBadgeClass(selected.method)}>
                    {selected.method}
                  </Badge>
                  <Badge variant="outline" className={statusBadgeClass(selected.status)}>
                    {selected.status}
                  </Badge>
                  <span className="font-mono font-medium">{selected.path}</span>
                  <span className="text-muted-foreground font-mono">{selected.durationMs}ms</span>
                </div>
                {selected.matchedRule && (
                  <div className="text-[11px] text-muted-foreground">
                    Matched rule: <code className="text-foreground">{selected.matchedRule}</code>
                  </div>
                )}
                {selected.proxyTarget && (
                  <div className="text-[11px] text-bayou font-mono">Proxied → {selected.proxyTarget}</div>
                )}
                {selected.reqBody !== undefined && (
                  <div>
                    <div className="text-[11px] font-semibold text-muted-foreground mb-1">Request Body</div>
                    <pre className="p-2 rounded bg-card border border-border font-mono text-[11px] overflow-x-auto">
                      {JSON.stringify(selected.reqBody, null, 2)}
                    </pre>
                  </div>
                )}
                <div>
                  <div className="text-[11px] font-semibold text-muted-foreground mb-1">Response Body</div>
                  <pre className="p-2 rounded bg-card border border-border font-mono text-[11px] overflow-x-auto max-h-36">
                    {typeof selected.resBody === 'string'
                      ? selected.resBody
                      : JSON.stringify(selected.resBody, null, 2)}
                  </pre>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
