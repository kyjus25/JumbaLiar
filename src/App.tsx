import React, { useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import {
  Activity,
  BookOpen,
  Command,
  Database,
  ExternalLink,
  FileJson,
  FileUp,
  Flame,
  Globe,
  Image as ImageIcon,
  LogOut,
  Moon,
  Settings,
  Sun,
  Terminal,
  Users,
} from 'lucide-react'
import { api, type User } from '@/lib/api'
import {
  queryClient,
  queryKeys,
  useAccounts,
  useApplications,
  useAuthStatus,
  useEndpoints,
  useMedia,
  useRealtimeQuerySync,
  useTypes,
} from '@/lib/queries'
import { AuthScreen } from '@/features/auth/AuthScreen'
import { TrafficDrawer } from '@/features/inspector/TrafficDrawer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import { Separator } from '@/components/ui/separator'
import { Toaster } from '@/components/ui/sonner'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export default function AppShell() {
  const { data: authData, isLoading } = useAuthStatus()
  const user = authData?.user ?? null
  const initialized = authData?.initialized ?? true

  const { data: types = [] } = useTypes(Boolean(user))
  const { data: endpoints = [] } = useEndpoints(Boolean(user))
  const { data: applications = [] } = useApplications(Boolean(user))
  const { data: media = [] } = useMedia(Boolean(user))
  const { data: accountsData } = useAccounts(Boolean(user))
  const teamCount = accountsData?.accounts.length ?? 0

  // Surgical SSE cache invalidation across tabs
  useRealtimeQuerySync(Boolean(user))

  const [dark, setDark] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function handleAuthenticated(u: User) {
    queryClient.setQueryData(queryKeys.auth, { initialized: true, user: u })
    await queryClient.invalidateQueries()
  }

  async function handleLogout() {
    await api.auth.logout()
    queryClient.setQueryData(queryKeys.auth, { initialized: true, user: null })
    queryClient.clear()
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-sm text-muted-foreground">
        Loading JumbaLiar...
      </div>
    )
  }

  if (!user) {
    return (
      <TooltipProvider>
        <AuthScreen initialized={initialized} onAuthenticated={handleAuthenticated} />
        <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" />
      </TooltipProvider>
    )
  }

  const canEdit = user.role === 'admin' || user.role === 'editor'

  const workbenchNav = [
    { to: '/types' as const, label: 'Types & Data', icon: Database, count: types.length },
    { to: '/endpoints' as const, label: 'Endpoints', icon: Flame, count: endpoints.length },
    { to: '/applications' as const, label: 'Applications', icon: Globe, count: applications.length },
    { to: '/media' as const, label: 'Media Assets', icon: ImageIcon, count: media.length },
  ]

  const workspaceNav = [
    { to: '/playground' as const, label: 'API Playground', icon: Terminal },
    { to: '/team' as const, label: 'Team & RBAC', icon: Users, count: teamCount },
    { to: '/settings' as const, label: 'Settings & Export', icon: Settings },
  ]

  const navItems = [
    ...workbenchNav,
    ...workspaceNav,
    { to: '/import' as const, label: 'OpenAPI Import', icon: FileUp },
  ]

  return (
    <TooltipProvider>
      <div className="h-screen flex overflow-hidden bg-background text-foreground">
        {/* Single Left Navigation Rail */}
        <aside className="w-56 shrink-0 border-r border-border bg-card flex flex-col">
          <Link to="/types" className="h-14 px-4 flex items-center gap-2.5 border-b border-border">
            <img src="/logo.png" alt="JumbaLiar" className="h-7 w-7 object-contain shrink-0" />
            <span className="font-semibold text-base tracking-tight">JumbaLiar</span>
          </Link>

          <div className="p-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPaletteOpen(true)}
              className="w-full justify-between text-xs text-muted-foreground font-normal"
            >
              <span className="flex items-center gap-1.5">
                <Command className="h-3.5 w-3.5" /> Quick jump...
              </span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">⌘K</kbd>
            </Button>
          </div>

          <nav className="flex-1 px-2.5 space-y-0.5 overflow-y-auto">
            {workbenchNav.map((item) => {
              const Icon = item.icon
              const active = location.pathname.startsWith(item.to)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    'w-full px-2.5 py-2 rounded-md text-xs font-medium flex items-center justify-between transition-colors',
                    active
                      ? 'bg-primary/12 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] opacity-75">{item.count}</span>
                </Link>
              )
            })}

            <Separator className="my-3" />

            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">Workspace</div>
              {workspaceNav.map((item) => {
                const Icon = item.icon
                const active = location.pathname.startsWith(item.to)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'w-full px-2.5 py-2 rounded-md text-xs font-medium flex items-center justify-between transition-colors',
                      active
                        ? 'bg-primary/12 text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {item.count !== undefined && (
                      <span className="font-mono text-[11px] opacity-75">{item.count}</span>
                    )}
                  </Link>
                )
              })}
            </div>

            <Separator className="my-3" />

            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">OpenAPI &amp; Specs</div>
              <Link
                to="/import"
                className={cn(
                  'w-full px-2.5 py-2 rounded-md text-xs font-medium flex items-center gap-2.5 transition-colors',
                  location.pathname.startsWith('/import')
                    ? 'bg-primary/12 text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                )}
              >
                <FileUp className="h-4 w-4" />
                OpenAPI Import
              </Link>
              <a
                href="/scalar-ui/"
                target="_blank"
                rel="noreferrer"
                className="w-full px-2.5 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-bayou" /> Scalar Reference
                </span>
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
              <a
                href="/swagger-ui/"
                target="_blank"
                rel="noreferrer"
                className="w-full px-2.5 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-primary" /> Swagger UI
                </span>
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
              <a
                href="/services/swagger.json"
                target="_blank"
                rel="noreferrer"
                className="w-full px-2.5 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <FileJson className="h-3.5 w-3.5 text-muted-foreground" /> swagger.json
                </span>
                <ExternalLink className="h-3 w-3 opacity-60" />
              </a>
            </div>
          </nav>

          <div className="p-3 border-t border-border flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">
                {user.firstName} {user.lastName}
              </div>
              <Badge variant="secondary" className="capitalize mt-0.5 text-[10px]">
                {user.role}
              </Badge>
            </div>
            <div className="flex items-center gap-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" onClick={() => setDark((v) => !v)}>
                    {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Toggle theme</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Sign out</TooltipContent>
              </Tooltip>
            </div>
          </div>
        </aside>

        {/* Full-Width Routed Content Column + Bottom Traffic Inspector */}
        <main className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 min-h-0">
            <Outlet />
          </div>

          <TrafficDrawer open={drawerOpen} onToggle={() => setDrawerOpen((v) => !v)} canClear={canEdit} />
        </main>

        {/* Real shadcn CommandDialog (cmdk) */}
        <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
          <CommandInput placeholder="Jump to a section, doc, or action..." />
          <CommandList>
            <CommandEmpty>No matching commands.</CommandEmpty>
            <CommandGroup heading="Navigation">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <CommandItem
                    key={item.to}
                    onSelect={() => {
                      navigate({ to: item.to })
                      setPaletteOpen(false)
                    }}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Tools & Docs">
              <CommandItem
                onSelect={() => {
                  setDrawerOpen((v) => !v)
                  setPaletteOpen(false)
                }}
              >
                <Activity className="h-4 w-4" />
                <span>Toggle Live Traffic Inspector</span>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  setDark((v) => !v)
                  setPaletteOpen(false)
                }}
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                <span>Toggle Dark / Light Theme</span>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  window.open('/scalar-ui/', '_blank')
                  setPaletteOpen(false)
                }}
              >
                <BookOpen className="h-4 w-4 text-saffron" />
                <span>Open Scalar API Reference</span>
              </CommandItem>
              <CommandItem
                onSelect={() => {
                  window.open('/swagger-ui/', '_blank')
                  setPaletteOpen(false)
                }}
              >
                <BookOpen className="h-4 w-4 text-okra" />
                <span>Open Swagger UI</span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </CommandDialog>

        <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" />
        {import.meta.env.DEV && (
          <TanStackDevtools
            config={{ position: 'bottom-right' }}
            plugins={[
              {
                name: 'TanStack Query',
                render: <ReactQueryDevtoolsPanel />,
              },
              {
                name: 'TanStack Router',
                render: <TanStackRouterDevtoolsPanel />,
              },
            ]}
          />
        )}
      </div>
    </TooltipProvider>
  )
}
