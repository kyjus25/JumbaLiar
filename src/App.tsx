import React, { useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import {
  Activity,
  BookOpen,
  ChevronsUpDown,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export default function AppShell() {
  const { data: authData, isLoading } = useAuthStatus()
  const user = authData?.user ?? null
  const initialized = authData?.initialized ?? true
  const registrationMode = authData?.registrationMode ?? 'invite_only'

  const { data: types = [] } = useTypes(Boolean(user))
  const { data: endpoints = [] } = useEndpoints(Boolean(user))
  const { data: applications = [] } = useApplications(Boolean(user))
  const { data: media = [] } = useMedia(Boolean(user))
  const { data: accountsData } = useAccounts(Boolean(user))
  const teamCount = accountsData?.accounts.length ?? 0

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
    queryClient.setQueryData(queryKeys.auth, { initialized: true, user: u, registrationMode })
    await queryClient.invalidateQueries()
  }

  async function handleLogout() {
    await api.auth.logout()
    queryClient.setQueryData(queryKeys.auth, { initialized: true, user: null, registrationMode })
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
        <AuthScreen
          initialized={initialized}
          registrationMode={registrationMode}
          onAuthenticated={handleAuthenticated}
        />
        <Toaster theme={dark ? 'dark' : 'light'} position="bottom-right" />
      </TooltipProvider>
    )
  }

  const canEdit = user.role === 'admin' || user.role === 'editor'
  const initials = `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || 'U'

  const mainNav = [
    { to: '/types' as const, label: 'Types & Data', icon: Database, count: types.length },
    { to: '/endpoints' as const, label: 'Endpoints', icon: Flame, count: endpoints.length },
    { to: '/applications' as const, label: 'Applications', icon: Globe, count: applications.length },
    { to: '/media' as const, label: 'Media Assets', icon: ImageIcon, count: media.length },
    { to: '/team' as const, label: 'Team & RBAC', icon: Users, count: teamCount },
  ]

  const paletteNav = [
    ...mainNav,
    { to: '/import' as const, label: 'OpenAPI Import', icon: FileUp },
    { to: '/settings' as const, label: 'Settings & Connections', icon: Settings },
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
            {mainNav.map((item) => {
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

          {/* Account Popover / Dropdown */}
          <div className="p-2.5 border-t border-border">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="w-full flex items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-accent transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-7 w-7 rounded-full bg-secondary text-secondary-foreground border border-border flex items-center justify-center text-[11px] font-semibold shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {user.firstName} {user.lastName}
                      </div>
                      <div className="text-[11px] text-muted-foreground capitalize truncate">{user.role}</div>
                    </div>
                  </div>
                  <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-52">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate">
                        {user.firstName} {user.lastName}
                      </span>
                      <Badge variant="secondary" className="capitalize text-[10px]">
                        {user.role}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground font-mono truncate">{user.email}</span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate({ to: '/settings' })}>
                  <Settings className="h-4 w-4" />
                  <span>Settings &amp; Connections</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDark((v) => !v)}>
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  <span>Switch to {dark ? 'Light' : 'Dark'} mode</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleLogout}
                  className="text-destructive focus:text-destructive"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
              {paletteNav.map((item) => {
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
