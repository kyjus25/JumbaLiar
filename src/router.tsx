import React from 'react'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  useNavigate,
  useParams,
  useSearch,
} from '@tanstack/react-router'
import AppShell from '@/App'
import {
  queryClient,
  queryKeys,
  useApplications,
  useAuthStatus,
  useEndpoints,
  useMedia,
  useTypes,
} from '@/lib/queries'
import { TypesView } from '@/features/types/TypesView'
import { EndpointsView } from '@/features/endpoints/EndpointsView'
import { ApplicationsView } from '@/features/applications/ApplicationsView'
import { ImporterView } from '@/features/importer/ImporterView'
import { MediaView } from '@/features/media/MediaView'
import { AccountsView } from '@/features/accounts/AccountsView'
import { PlaygroundView } from '@/features/playground/PlaygroundView'
import { SettingsView } from '@/features/settings/SettingsView'

function useCanEdit() {
  const { data } = useAuthStatus()
  return data?.user?.role === 'admin' || data?.user?.role === 'editor'
}

const rootRoute = createRootRoute({
  component: AppShell,
})

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <Navigate to="/types" replace />,
})

function TypesPage({ initialSelectedId }: { initialSelectedId?: string | 'new' | null }) {
  const { data: types = [] } = useTypes()
  const canEdit = useCanEdit()
  const navigate = useNavigate()

  return (
    <TypesView
      types={types}
      canEdit={canEdit}
      selectedIdFromRoute={initialSelectedId ?? null}
      onSelectId={(id) => {
        if (!id) navigate({ to: '/types' })
        else if (id === 'new') navigate({ to: '/types/new' })
        else navigate({ to: '/types/$typeId', params: { typeId: id } })
      }}
      onRefresh={async () => {
        await queryClient.invalidateQueries({ queryKey: queryKeys.types })
      }}
      onCreateEndpointForType={(typeId) => {
        navigate({ to: '/endpoints/new', search: { typeId } })
      }}
    />
  )
}

const typesListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/types',
  component: () => <TypesPage initialSelectedId={null} />,
})

const typesNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/types/new',
  component: () => <TypesPage initialSelectedId="new" />,
})

const typesDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/types/$typeId',
  component: function TypeDetailRoute() {
    const { typeId } = useParams({ from: '/types/$typeId' })
    return <TypesPage initialSelectedId={typeId} />
  },
})

function EndpointsPage({ initialSelectedId }: { initialSelectedId?: string | 'new' | 'pick' | null }) {
  const { data: endpoints = [] } = useEndpoints()
  const { data: types = [] } = useTypes()
  const { data: applications = [] } = useApplications()
  const canEdit = useCanEdit()
  const navigate = useNavigate()
  const search = useSearch({ strict: false }) as { typeId?: string }

  return (
    <EndpointsView
      endpoints={endpoints}
      types={types}
      applications={applications}
      canEdit={canEdit}
      selectedIdFromRoute={initialSelectedId ?? null}
      onSelectId={(id) => {
        if (!id) navigate({ to: '/endpoints' })
        else if (id === 'pick' || id === 'new') navigate({ to: '/endpoints/new', search: {} })
        else navigate({ to: '/endpoints/$endpointId', params: { endpointId: id } })
      }}
      onRefresh={async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.endpoints }),
          queryClient.invalidateQueries({ queryKey: queryKeys.types }),
        ])
      }}
      initialTypeId={search?.typeId ?? null}
      onGoToTypes={() => navigate({ to: '/types' })}
    />
  )
}

const endpointsListRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/endpoints',
  component: () => <EndpointsPage initialSelectedId={null} />,
})

const endpointsNewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/endpoints/new',
  validateSearch: (search: Record<string, unknown>): { typeId?: string } => ({
    ...(typeof search.typeId === 'string' ? { typeId: search.typeId } : {}),
  }),
  component: function EndpointsNewRoute() {
    const { typeId } = useSearch({ from: '/endpoints/new' })
    return <EndpointsPage initialSelectedId={typeId ? 'new' : 'pick'} />
  },
})

const endpointsDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/endpoints/$endpointId',
  component: function EndpointsDetailRoute() {
    const { endpointId } = useParams({ from: '/endpoints/$endpointId' })
    return <EndpointsPage initialSelectedId={endpointId} />
  },
})

const applicationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/applications',
  component: function ApplicationsRoute() {
    const { data: applications = [] } = useApplications()
    const canEdit = useCanEdit()
    return (
      <ApplicationsView
        applications={applications}
        canEdit={canEdit}
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: queryKeys.applications })
        }}
      />
    )
  },
})

const importRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/import',
  component: function ImportRoute() {
    const canEdit = useCanEdit()
    return (
      <ImporterView
        canEdit={canEdit}
        onRefresh={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.types }),
            queryClient.invalidateQueries({ queryKey: queryKeys.endpoints }),
          ])
        }}
      />
    )
  },
})

const mediaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/media',
  component: function MediaRoute() {
    const { data: media = [] } = useMedia()
    const canEdit = useCanEdit()
    return (
      <MediaView
        media={media}
        canEdit={canEdit}
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: queryKeys.media })
        }}
      />
    )
  },
})

const teamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/team',
  component: function TeamRoute() {
    const { data } = useAuthStatus()
    if (!data?.user) return null
    return <AccountsView currentUser={data.user} />
  },
})

const playgroundRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/playground',
  component: function PlaygroundRoute() {
    const { data: endpoints = [] } = useEndpoints()
    const { data: types = [] } = useTypes()
    return <PlaygroundView endpoints={endpoints} types={types} />
  },
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsView,
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  typesListRoute,
  typesNewRoute,
  typesDetailRoute,
  endpointsListRoute,
  endpointsNewRoute,
  endpointsDetailRoute,
  applicationsRoute,
  importRoute,
  mediaRoute,
  teamRoute,
  playgroundRoute,
  settingsRoute,
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
