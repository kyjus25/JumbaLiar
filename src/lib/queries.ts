import { useEffect } from 'react'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export const queryKeys = {
  auth: ['auth'] as const,
  types: ['types'] as const,
  typeRecords: (typeId: string) => ['types', typeId, 'records'] as const,
  endpoints: ['endpoints'] as const,
  applications: ['applications'] as const,
  media: ['media'] as const,
  accounts: ['accounts'] as const,
  traffic: ['traffic'] as const,
}

export function useAuthStatus() {
  return useQuery({
    queryKey: queryKeys.auth,
    queryFn: api.auth.status,
  })
}

export function useTypes(enabled = true) {
  return useQuery({
    queryKey: queryKeys.types,
    queryFn: api.types.list,
    enabled,
  })
}

export function useTypeRecords(typeId: string | null) {
  return useQuery({
    queryKey: typeId ? queryKeys.typeRecords(typeId) : ['types', 'none', 'records'],
    queryFn: () => api.types.records(typeId!),
    enabled: Boolean(typeId && typeId !== 'new'),
  })
}

export function useEndpoints(enabled = true) {
  return useQuery({
    queryKey: queryKeys.endpoints,
    queryFn: api.endpoints.list,
    enabled,
  })
}

export function useApplications(enabled = true) {
  return useQuery({
    queryKey: queryKeys.applications,
    queryFn: api.applications.list,
    enabled,
  })
}

export function useMedia(enabled = true) {
  return useQuery({
    queryKey: queryKeys.media,
    queryFn: api.media.list,
    enabled,
  })
}

export function useAccounts(enabled = true) {
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: api.accounts.list,
    enabled,
  })
}

/**
 * Connects to /_api/ui/stream (SSE) and surgically invalidates only the affected
 * TanStack Query cache keys whenever any teammate edits Types, Endpoints, Records, etc.
 */
export function useRealtimeQuerySync(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const es = new EventSource('/_api/ui/stream')
    es.addEventListener('ui_change', (evt) => {
      try {
        const change = JSON.parse((evt as MessageEvent).data) as {
          resource: 'endpoints' | 'types' | 'records' | 'applications' | 'media' | 'accounts'
          id?: string
        }
        switch (change.resource) {
          case 'types':
            queryClient.invalidateQueries({ queryKey: queryKeys.types })
            break
          case 'records':
            queryClient.invalidateQueries({ queryKey: queryKeys.types })
            if (change.id) {
              queryClient.invalidateQueries({ queryKey: queryKeys.typeRecords(change.id) })
            }
            break
          case 'endpoints':
            queryClient.invalidateQueries({ queryKey: queryKeys.endpoints })
            queryClient.invalidateQueries({ queryKey: queryKeys.types })
            break
          case 'applications':
            queryClient.invalidateQueries({ queryKey: queryKeys.applications })
            break
          case 'media':
            queryClient.invalidateQueries({ queryKey: queryKeys.media })
            break
          case 'accounts':
            queryClient.invalidateQueries({ queryKey: queryKeys.accounts })
            break
        }
      } catch {
        // ignore malformed SSE payload
      }
    })
    return () => es.close()
  }, [enabled])
}
