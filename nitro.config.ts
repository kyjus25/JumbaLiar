import { defineConfig } from 'nitro'

export default defineConfig({
  serverDir: 'server',
  preset: 'bun',
  features: {
    websocket: true,
  },
  experimental: {
    openAPI: true,
  },
  openAPI: {
    route: '/services/swagger.json',
    production: 'runtime',
    meta: {
      title: 'JumbaLiar API',
      description: 'Team-shared mock API & proxy workbench',
      version: '2.0.0',
    },
    ui: {
      scalar: {
        route: '/scalar-ui/',
      },
      swagger: {
        route: '/swagger-ui/',
      },
    },
  },
})
