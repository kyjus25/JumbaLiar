import { createEventStream, defineHandler } from 'nitro/h3'
import { requireAuth } from '../../../auth'
import { realtimeBus } from '../../../realtime/bus'

export default defineHandler(async (event) => {
  await requireAuth(event)
  const stream = createEventStream(event)

  const unsubscribe = realtimeBus.onTraffic((entry) => {
    stream.push({
      event: 'traffic',
      data: JSON.stringify(entry),
    })
  })

  stream.onClosed(() => {
    unsubscribe()
  })

  await stream.push({
    event: 'connected',
    data: JSON.stringify({ status: 'connected' }),
  })

  return stream.send()
})
