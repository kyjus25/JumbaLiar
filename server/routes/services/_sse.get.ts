import { createEventStream, defineHandler, getQuery } from 'nitro/h3'
import { realtimeBus } from '../../realtime/bus'

export default defineHandler(async (event) => {
  const query = getQuery(event) as { type?: string }
  const filterType = query.type?.toLowerCase()

  const stream = createEventStream(event)
  const unsubscribe = realtimeBus.onDataChange((change) => {
    if (filterType && change.typeName.toLowerCase() !== filterType) return
    stream.push({
      event: change.changeType.toLowerCase(),
      data: JSON.stringify(change),
    })
  })

  stream.onClosed(() => {
    unsubscribe()
  })

  await stream.push({
    event: 'connected',
    data: JSON.stringify({ status: 'listening', filter: filterType || '*' }),
  })

  return stream.send()
})
