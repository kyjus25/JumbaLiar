import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { verifyToken } from '../auth'
import { realtimeBus, type DataChangeEvent } from './bus'

export interface DtoMonitorPeerLike {
  id: string
  send: (data: string) => void
}

interface MonitorSession {
  sessionId: string
  authenticatedAs: string | null
  watches: Set<string>
  unsubscribe: () => void
}

const sessions = new Map<string, MonitorSession>()

export function matchesWatchedDto(watchedDto: string, typeName: string): boolean {
  if (watchedDto === '*') return true
  const w = watchedDto.trim().toLowerCase()
  const t = typeName.trim().toLowerCase()
  if (w === t) return true
  // Support fully-qualified Java/OSGi DTO names like "dhc.osgi.user.api.dto.Unit" matching Type "Unit"
  if (w.endsWith('.' + t)) return true
  // Also support reverse (Type named "dhc.osgi.user.api.dto.Unit" watched as "Unit")
  if (t.endsWith('.' + w)) return true
  return false
}

async function resolveDisplayName(token: string): Promise<string> {
  const db = getDb()

  // 1. Check if it's a valid JumbaLiar JWT
  const payload = await verifyToken(token)
  if (payload) {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, payload.sub)).limit(1)
    if (user) return `${user.firstName} ${user.lastName}`.trim()
  }

  // 2. Otherwise (e.g. external UUID session token in mock workbench), resolve first active user or fallback
  const [firstUser] = await db.select().from(schema.users).where(eq(schema.users.active, true)).limit(1)
  if (firstUser) {
    return `${firstUser.firstName} ${firstUser.lastName}`.trim()
  }
  return 'Mock User'
}

export function handleDtoMonitorOpen(peer: DtoMonitorPeerLike) {
  const sessionId = crypto.randomUUID()
  const watches = new Set<string>()

  const unsubscribe = realtimeBus.onDataChange((change: DataChangeEvent) => {
    for (const watchedDto of watches) {
      if (matchesWatchedDto(watchedDto, change.typeName)) {
        peer.send(
          JSON.stringify({
            changeType: change.changeType,
            dtoName: watchedDto,
            typeName: change.typeName,
            id: change.id,
            data: change.data,
            timestamp: change.timestamp,
          })
        )
      }
    }
  })

  sessions.set(peer.id, {
    sessionId,
    authenticatedAs: null,
    watches,
    unsubscribe,
  })

  peer.send(`Connected SessionId: ${sessionId}`)
}

export async function handleDtoMonitorMessage(peer: DtoMonitorPeerLike, rawText: string) {
  const session = sessions.get(peer.id)
  if (!session) return

  const text = rawText.trim()
  if (!text) return

  if (text.toLowerCase() === 'ping') {
    peer.send(': Pong')
    return
  }

  if (text.startsWith('auth ')) {
    const token = text.slice(5).trim()
    const displayName = await resolveDisplayName(token)
    session.authenticatedAs = displayName
    peer.send(`Logged in as ${displayName}`)
    return
  }

  if (text.startsWith('watch ')) {
    const dtoName = text.slice(6).trim()
    if (dtoName) {
      session.watches.add(dtoName)
      peer.send(`Watch added for ${dtoName}`)
    }
    return
  }

  if (text.startsWith('unwatch ')) {
    const dtoName = text.slice(8).trim()
    if (dtoName) {
      session.watches.delete(dtoName)
      peer.send(`Watch removed for ${dtoName}`)
    }
    return
  }

  if (text.toLowerCase() === 'list') {
    peer.send(JSON.stringify([...session.watches]))
  }
}

export function handleDtoMonitorClose(peer: DtoMonitorPeerLike) {
  const session = sessions.get(peer.id)
  if (session) {
    session.unsubscribe()
    sessions.delete(peer.id)
  }
}
