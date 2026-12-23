import {
  defineHandler,
  getQuery,
  getRequestHeaders,
  getRequestURL,
  getRouterParam,
  readBody,
  setResponseHeader,
  setResponseStatus,
} from 'nitro/h3'
import { dispatchServiceRequest } from '../../engine/dispatcher'

export default defineHandler(async (event) => {
  setResponseHeader(event, 'access-control-allow-origin', '*')
  setResponseHeader(event, 'access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  setResponseHeader(event, 'access-control-allow-headers', '*')

  const method = (event.req.method || 'GET').toUpperCase()
  if (method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }

  const subPath = getRouterParam(event, 'path') || ''
  const url = getRequestURL(event)
  const query = getQuery(event) as Record<string, string>
  const headers = getRequestHeaders(event)

  let body: unknown = undefined
  if (!['GET', 'HEAD'].includes(method)) {
    body = await readBody(event).catch(() => undefined)
  }

  const result = await dispatchServiceRequest({
    method,
    subPath,
    query,
    headers,
    body,
    rawQueryString: url.search ? url.search.slice(1) : '',
  })

  setResponseStatus(event, result.status)
  for (const [key, val] of Object.entries(result.headers)) {
    setResponseHeader(event, key, val)
  }

  return result.body
})
