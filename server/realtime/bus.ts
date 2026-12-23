export interface DataChangeEvent {
  changeType: 'CREATED' | 'UPDATED' | 'DELETED'
  typeName: string
  typeId: string
  id: string
  data?: unknown
  timestamp: number
}

export interface UiChangeEvent {
  resource: 'endpoints' | 'types' | 'records' | 'applications' | 'media' | 'accounts'
  action: 'created' | 'updated' | 'deleted' | 'seeded' | 'imported'
  id?: string
  timestamp: number
}

export interface TrafficEvent {
  id: string
  timestamp: number
  method: string
  path: string
  mode: 'mock' | 'proxy' | 'unmatched'
  endpointId?: string | null
  matchedRule?: string | null
  proxyTarget?: string | null
  status: number
  durationMs: number
  reqHeaders: Record<string, string>
  reqBody?: unknown
  resHeaders: Record<string, string>
  resBody?: unknown
}

type Listener<T> = (payload: T) => void

class RealtimeBus {
  private dataListeners = new Set<Listener<DataChangeEvent>>()
  private uiListeners = new Set<Listener<UiChangeEvent>>()
  private trafficListeners = new Set<Listener<TrafficEvent>>()

  emitDataChange(event: DataChangeEvent) {
    for (const listener of this.dataListeners) {
      try {
        listener(event)
      } catch {
        // ignore broken stream listeners
      }
    }
    this.emitUiChange({
      resource: 'records',
      action: event.changeType.toLowerCase() as 'created' | 'updated' | 'deleted',
      id: event.typeId,
      timestamp: event.timestamp,
    })
  }

  onDataChange(listener: Listener<DataChangeEvent>): () => void {
    this.dataListeners.add(listener)
    return () => this.dataListeners.delete(listener)
  }

  emitUiChange(event: UiChangeEvent) {
    for (const listener of this.uiListeners) {
      try {
        listener(event)
      } catch {
        // ignore broken stream listeners
      }
    }
  }

  onUiChange(listener: Listener<UiChangeEvent>): () => void {
    this.uiListeners.add(listener)
    return () => this.uiListeners.delete(listener)
  }

  emitTraffic(event: TrafficEvent) {
    for (const listener of this.trafficListeners) {
      try {
        listener(event)
      } catch {
        // ignore broken stream listeners
      }
    }
  }

  onTraffic(listener: Listener<TrafficEvent>): () => void {
    this.trafficListeners.add(listener)
    return () => this.trafficListeners.delete(listener)
  }
}

export const realtimeBus = new RealtimeBus()
