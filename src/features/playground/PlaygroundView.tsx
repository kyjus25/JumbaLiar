import React, { useEffect, useRef, useState } from 'react'
import { Play, Plug, Radio, Send, Unplug } from 'lucide-react'
import { toast } from 'sonner'
import type { EndpointModel, HttpMethod, TypeModel } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn, statusBadgeClass } from '@/lib/utils'

interface PlaygroundViewProps {
  endpoints: EndpointModel[]
  types: TypeModel[]
}

export function PlaygroundView({ endpoints, types }: PlaygroundViewProps) {
  // REST tester state
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [path, setPath] = useState(endpoints[0]?.path || '/hello')
  const [headersJson, setHeadersJson] = useState('{\n  "content-type": "application/json"\n}')
  const [bodyJson, setBodyJson] = useState('{\n  \n}')
  const [restResp, setRestResp] = useState<{ status: number; ms: number; body: string } | null>(null)
  const [sending, setSending] = useState(false)

  // WebSocket /ws/dtoMonitor tester state
  const wsRef = useRef<WebSocket | null>(null)
  const [wsConnected, setWsConnected] = useState(false)
  const [wsInput, setWsInput] = useState('ping')
  const [wsLogs, setWsLogs] = useState<Array<{ dir: 'in' | 'out'; text: string; ts: string }>>([])

  // SSE /services/_sse tester state
  const sseRef = useRef<EventSource | null>(null)
  const [sseConnected, setSseConnected] = useState(false)
  const [sseFilter, setSseFilter] = useState('')
  const [sseLogs, setSseLogs] = useState<Array<{ event: string; data: string; ts: string }>>([])

  useEffect(() => {
    return () => {
      wsRef.current?.close()
      sseRef.current?.close()
    }
  }, [])

  function selectEndpointPreset(id: string) {
    const ep = endpoints.find((e) => e.id === id)
    if (!ep) return
    setMethod(ep.method)
    setPath(ep.path.replace(/:([a-zA-Z0-9_]+)/g, '123'))
  }

  async function sendRest() {
    setSending(true)
    const started = performance.now()
    try {
      const parsedHeaders = JSON.parse(headersJson || '{}') as Record<string, string>
      const url = `/services${path.startsWith('/') ? '' : '/'}${path}`
      const res = await fetch(url, {
        method,
        headers: parsedHeaders,
        body: ['GET', 'DELETE'].includes(method) ? undefined : bodyJson,
      })
      const text = await res.text()
      let formatted = text
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        // plain text
      }
      setRestResp({ status: res.status, ms: Math.round(performance.now() - started), body: formatted })
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Request failed')
    } finally {
      setSending(false)
    }
  }

  function connectWs() {
    if (wsRef.current) wsRef.current.close()
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/dtoMonitor`)
    wsRef.current = ws
    ws.onopen = () => setWsConnected(true)
    ws.onmessage = (evt) => {
      setWsLogs((prev) => [{ dir: 'in' as const, text: String(evt.data), ts: new Date().toLocaleTimeString() }, ...prev].slice(0, 100))
    }
    ws.onclose = () => setWsConnected(false)
    ws.onerror = () => toast.error('WebSocket connection failed')
  }

  function sendWs(cmd: string) {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      toast.error('Connect to /ws/dtoMonitor first.')
      return
    }
    wsRef.current.send(cmd)
    setWsLogs((prev) => [{ dir: 'out' as const, text: cmd, ts: new Date().toLocaleTimeString() }, ...prev].slice(0, 100))
  }

  function connectSse() {
    sseRef.current?.close()
    const url = sseFilter.trim() ? `/services/_sse?type=${encodeURIComponent(sseFilter.trim())}` : '/services/_sse'
    const es = new EventSource(url)
    sseRef.current = es
    const push = (event: string) => (e: MessageEvent) => {
      setSseLogs((prev) => [{ event, data: String(e.data), ts: new Date().toLocaleTimeString() }, ...prev].slice(0, 100))
    }
    es.addEventListener('connected', (e) => {
      setSseConnected(true)
      push('connected')(e as MessageEvent)
    })
    es.addEventListener('created', (e) => push('created')(e as MessageEvent))
    es.addEventListener('updated', (e) => push('updated')(e as MessageEvent))
    es.addEventListener('deleted', (e) => push('deleted')(e as MessageEvent))
    es.onerror = () => setSseConnected(false)
  }

  return (
    <div className="h-full overflow-y-auto p-6 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">API Playground</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Test your REST endpoints, watch live <code className="text-foreground">/ws/dtoMonitor</code> WebSocket events, or listen to <code className="text-foreground">/services/_sse</code>.
          </p>
        </div>

        <Tabs defaultValue="rest" className="space-y-4">
          <TabsList>
            <TabsTrigger value="rest">REST Client</TabsTrigger>
            <TabsTrigger value="ws">WebSocket (/ws/dtoMonitor)</TabsTrigger>
            <TabsTrigger value="sse">SSE Feed (/services/_sse)</TabsTrigger>
          </TabsList>

          {/* REST Client */}
          <TabsContent value="rest" className="space-y-4">
            <Card>
              <CardContent className="space-y-4">
                {endpoints.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>Load from your Endpoints</Label>
                    <Select onValueChange={selectEndpointPreset}>
                      <SelectTrigger className="w-full font-mono text-xs">
                        <SelectValue placeholder="Pick an existing endpoint..." />
                      </SelectTrigger>
                      <SelectContent>
                        {endpoints.map((ep) => (
                          <SelectItem key={ep.id} value={ep.id} className="font-mono text-xs">
                            {ep.method} /services{ep.path}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Select value={method} onValueChange={(v) => setMethod(v as HttpMethod)}>
                    <SelectTrigger className="w-28 font-mono">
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
                  <div className="flex items-center flex-1 min-w-[220px]">
                    <span className="h-9 px-3 inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted text-xs font-mono text-muted-foreground">
                      /services
                    </span>
                    <Input className="rounded-l-none font-mono" value={path} onChange={(e) => setPath(e.target.value)} />
                  </div>
                  <Button onClick={sendRest} disabled={sending}>
                    <Play className="h-4 w-4" /> {sending ? 'Sending...' : 'Send'}
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Headers (JSON)</Label>
                    <Textarea className="font-mono text-xs min-h-[110px]" value={headersJson} onChange={(e) => setHeadersJson(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Body (JSON)</Label>
                    <Textarea
                      className="font-mono text-xs min-h-[110px]"
                      value={bodyJson}
                      disabled={method === 'GET' || method === 'DELETE'}
                      onChange={(e) => setBodyJson(e.target.value)}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {restResp && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm">Response</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn('font-mono', statusBadgeClass(restResp.status))}>
                      HTTP {restResp.status}
                    </Badge>
                    <span className="font-mono text-xs text-muted-foreground">{restResp.ms}ms</span>
                  </div>
                </CardHeader>
                <CardContent>
                  <pre className="p-3 rounded-lg bg-muted/50 border border-border font-mono text-xs overflow-x-auto max-h-80">
                    {restResp.body}
                  </pre>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* WebSocket /ws/dtoMonitor */}
          <TabsContent value="ws" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-sm font-mono">/ws/dtoMonitor</CardTitle>
                  <CardDescription className="text-xs">
                    Send <code>auth &lt;token&gt;</code>, <code>watch &lt;dtoName&gt;</code>, or <code>ping</code> commands.
                  </CardDescription>
                </div>
                {wsConnected ? (
                  <Button variant="outline" size="sm" onClick={() => wsRef.current?.close()}>
                    <Unplug className="h-3.5 w-3.5 text-destructive" /> Disconnect
                  </Button>
                ) : (
                  <Button size="sm" onClick={connectWs}>
                    <Plug className="h-3.5 w-3.5" /> Connect
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" size="sm" disabled={!wsConnected} onClick={() => sendWs(`auth ${crypto.randomUUID()}`)}>
                    auth &lt;uuid&gt;
                  </Button>
                  <Button variant="secondary" size="sm" disabled={!wsConnected} onClick={() => sendWs('ping')}>
                    ping
                  </Button>
                  {types.slice(0, 4).map((t) => (
                    <Button key={t.id} variant="outline" size="sm" disabled={!wsConnected} onClick={() => sendWs(`watch ${t.name}`)}>
                      watch {t.name}
                    </Button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <Input
                    className="font-mono text-xs"
                    value={wsInput}
                    onChange={(e) => setWsInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendWs(wsInput)}
                    placeholder="watch dhc.osgi.user.api.dto.Unit"
                  />
                  <Button variant="secondary" disabled={!wsConnected} onClick={() => sendWs(wsInput)}>
                    <Send className="h-3.5 w-3.5" /> Send
                  </Button>
                </div>

                <div className="rounded-lg border border-border bg-muted/40 p-3 max-h-64 overflow-y-auto space-y-1.5 font-mono text-xs">
                  {wsLogs.length === 0 ? (
                    <div className="text-muted-foreground">Not connected yet. Click Connect to open /ws/dtoMonitor.</div>
                  ) : (
                    wsLogs.map((l, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="text-muted-foreground shrink-0">{l.ts}</span>
                        <span className={l.dir === 'out' ? 'text-bayou' : 'text-okra'}>{l.dir === 'out' ? '→' : '←'}</span>
                        <span className="break-all">{l.text}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* SSE Feed */}
          <TabsContent value="sse" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-sm font-mono">/services/_sse</CardTitle>
                  <CardDescription className="text-xs">Live Server-Sent Events stream whenever Type records change.</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    className="h-8 w-44 text-xs font-mono"
                    value={sseFilter}
                    onChange={(e) => setSseFilter(e.target.value)}
                    placeholder="Optional type filter..."
                  />
                  {sseConnected ? (
                    <Button variant="outline" size="sm" onClick={() => { sseRef.current?.close(); setSseConnected(false) }}>
                      Stop
                    </Button>
                  ) : (
                    <Button size="sm" onClick={connectSse}>
                      <Radio className="h-3.5 w-3.5" /> Listen
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg border border-border bg-muted/40 p-3 max-h-64 overflow-y-auto space-y-1.5 font-mono text-xs">
                  {sseLogs.length === 0 ? (
                    <div className="text-muted-foreground">Click Listen, then create/seed a Type record to watch events arrive live.</div>
                  ) : (
                    sseLogs.map((l, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="text-muted-foreground shrink-0">{l.ts}</span>
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {l.event}
                        </Badge>
                        <span className="break-all">{l.data}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
