import { createError, defineHandler } from 'nitro/h3'
import { imageSize } from 'image-size'
import path from 'node:path'
import { getDb, schema, UPLOADS_DIR } from '../../../db'
import { requireAuth } from '../../../auth'

const ALLOWED_MIMES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
}

const MAX_BYTES = 10 * 1024 * 1024 // 10MB

export default defineHandler(async (event) => {
  const user = await requireAuth(event, ['admin', 'editor'])
  const formData = await event.req.formData()
  const file = formData.get('file')

  if (!(file instanceof File)) {
    throw createError({ statusCode: 400, statusMessage: 'Expected multipart form field "file"' })
  }

  const ext = ALLOWED_MIMES[file.type]
  if (!ext) {
    throw createError({
      statusCode: 415,
      statusMessage: `Unsupported file type "${file.type}". Allowed: PNG, JPEG, WebP, GIF, SVG.`,
    })
  }

  if (file.size > MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'File exceeds 10MB limit' })
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  let width: number | null = null
  let height: number | null = null
  try {
    const dims = imageSize(bytes)
    width = dims.width ?? null
    height = dims.height ?? null
  } catch {
    // non-fatal if dimensions cannot be extracted
  }

  const id = crypto.randomUUID()
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .slice(0, 40) || 'asset'
  const filename = `${id.slice(0, 8)}-${safeBase}${ext}`
  const destPath = path.join(UPLOADS_DIR, filename)

  await Bun.write(destPath, bytes)

  const db = getDb()
  const now = new Date()
  await db.insert(schema.mediaAssets).values({
    id,
    filename,
    originalName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    width,
    height,
    uploadedBy: user.id,
    createdAt: now,
  })

  return {
    id,
    filename,
    originalName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    width,
    height,
    url: `/uploads/${filename}`,
    createdAt: now,
  }
})
