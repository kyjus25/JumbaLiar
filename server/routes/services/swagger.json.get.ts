import { defineHandler, getRequestURL } from 'nitro/h3'
import { generateOpenApiDocument } from '../../engine/openapi-generator'

export default defineHandler(async (event) => {
  const url = getRequestURL(event)
  return generateOpenApiDocument(url.origin)
})
