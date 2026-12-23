import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function methodBadgeClass(method: string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'bg-okra/15 text-okra border-okra/30'
    case 'POST':
      return 'bg-bayou/15 text-bayou border-bayou/30'
    case 'PUT':
    case 'PATCH':
      return 'bg-saffron/15 text-saffron border-saffron/30'
    case 'DELETE':
      return 'bg-crimson/15 text-crimson border-crimson/30'
    default:
      return 'bg-muted text-muted-foreground border-border'
  }
}

export function statusBadgeClass(status: number): string {
  if (status >= 200 && status < 300) return 'bg-okra/15 text-okra border-okra/30'
  if (status >= 300 && status < 400) return 'bg-bayou/15 text-bayou border-bayou/30'
  if (status >= 400 && status < 500) return 'bg-saffron/15 text-saffron border-saffron/30'
  return 'bg-crimson/15 text-crimson border-crimson/30'
}

export function buildCurl(entry: {
  method: string
  path: string
  reqHeaders?: Record<string, string>
  reqBody?: unknown
}): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
  const parts = [`curl -X ${entry.method} "${origin}${entry.path}"`]
  if (entry.reqHeaders) {
    for (const [k, v] of Object.entries(entry.reqHeaders)) {
      if (['host', 'content-length', 'connection', 'accept-encoding'].includes(k.toLowerCase())) continue
      parts.push(`-H "${k}: ${v}"`)
    }
  }
  if (entry.reqBody !== undefined && entry.reqBody !== null && entry.method !== 'GET') {
    const serialized = typeof entry.reqBody === 'string' ? entry.reqBody : JSON.stringify(entry.reqBody)
    parts.push(`-d '${serialized.replace(/'/g, "'\\''")}'`)
  }
  return parts.join(' \\\n  ')
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
