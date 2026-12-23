import { defineWebSocketHandler } from 'nitro/h3'
import {
  handleDtoMonitorClose,
  handleDtoMonitorMessage,
  handleDtoMonitorOpen,
} from '../../realtime/dto-monitor'

export default defineWebSocketHandler({
  open(peer) {
    handleDtoMonitorOpen(peer)
  },
  async message(peer, message) {
    await handleDtoMonitorMessage(peer, message.text())
  },
  close(peer) {
    handleDtoMonitorClose(peer)
  },
})
