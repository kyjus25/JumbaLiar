<p align="center">
  <img src="./public/logo.png" width="96" height="96" alt="JumbaLiar Logo" />
</p>

# JumbaLiar v2

A spicy, team-shared mock API & proxy workbench built with **Bun + Nitro v3 + React + Vite + shadcn/ui + Drizzle (`bun:sqlite`) + Valibot**.

## What's New in v2

- **Zero-restart dynamic routing**: In-memory `rou3` radix router rebuilds atomically on every edit (no more `process.exit()`).
- **Single container, zero external DB**: Embedded SQLite via `bun:sqlite` + Drizzle ORM stored in `/data/jumbaliar.db`.
- **Explicit per-endpoint Mock vs. Proxy**: Toggle any endpoint between local conditional mock rules and forwarding to a chosen upstream Application (with per-app TLS verification).
- **Conditional Rule Engine + Chaos/Latency + Mock Auth**: Match on path params, query params, headers, JSON body keys, or simulated mock users; inject latency, jitter, or failure rates.
- **Valibot Payload Validation & Faker.js Seeding**: Define structured Types/DTOs, validate incoming requests with Valibot, and seed realistic fake data in one click.
- **Live OpenAPI 3.1 + Nitro v3 Scalar & Swagger**: Always-fresh `/_openapi.json` served via `/_scalar` and `/_swagger`, plus **OpenAPI v1 (Swagger 1.2), v2 (Swagger 2.0), and v3 (3.0/3.1)** import.
- **Live Traffic Inspector & SSE Change Feed**: Real-time request/response inspector drawer + `/services/_sse` data change stream.
- **First-run Admin Bootstrap & RBAC**: Invite-only team onboarding (`Admin`, `Editor`, `Viewer`), Argon2id password hashing via `Bun.password`, and path-safe media uploads.

## Quick Start (Local with Bun)

```bash
bun install
bun run dev
```

Open `http://localhost:3000`. On first launch, create your Admin account via the setup wizard.

## Docker

```bash
docker compose up --build -d
```

- Workbench UI: `http://localhost:3000`
- Scalar API Reference: `http://localhost:3000/scalar-ui/`
- Swagger UI: `http://localhost:3000/swagger-ui/`
- OpenAPI / Swagger JSON: `http://localhost:3000/services/swagger.json`
- Mock & Proxy endpoints: `http://localhost:3000/services/*`
- Real-time SSE Change Feed: `http://localhost:3000/services/_sse`
- WebSocket DTO Monitor: `ws://localhost:3000/ws/dtoMonitor`
