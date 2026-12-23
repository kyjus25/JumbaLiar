import { createError, defineHandler, getRouterParam, setResponseHeader } from 'nitro/h3'
import path from 'node:path'
import { UPLOADS_DIR } from '../../db'

export default defineHandler(async (event) => {
  const filename = getRouterParam(event, 'filename')
  if (!filename) throw createError({ statusCode: 400, statusMessage: 'Missing filename' })

  const cleanName = path.basename(filename)
  const resolved = path.resolve(UPLOADS_DIR, cleanName)
  if (!resolved.startsWith(path.resolve(UPLOADS_DIR))) {
    throw createError({ statusCode: 403, statusMessage: 'Forbidden path' })
  }

  const file = Bun.file(resolved)
  if (!(await file.exists())) {
    throw createError({ statusCode: 404, statusMessage: 'File not found' })
  }

  setResponseHeader(event, 'content-type', file.type || 'application/octet-stream')
  setResponseHeader(event, 'cache-control', 'public, max-age=31536000, immutable')
  return file
})
