# Krikbuzz Live

> **Every Ball. Every Moment. Live.**

A production-ready, mobile-first real-time cricket match centre built with **Next.js (App Router)**, **NestJS**, **Prisma + PostgreSQL**, **Redis Pub/Sub**, and **native WebSockets (`ws`)**.

## Core Features

- **Always-Live Simulated T20 Feed (`demo`)**: Deterministic cricket scoring engine generating one delivery every ~2 seconds, persisted transactionally with monotonic `seq` across match cycles and automatic recovery after restarts.
- **Native WebSocket Fan-Out & Race-Safe Replay (`/ws`)**: Raw JSON frames (`{ "type": "ball", "seq": 106, ... }`), heartbeat ping/pong, bounded backpressure buffers, and replay/live merge preventing dropped or out-of-order deliveries.
- **Over Predictions & Live Leaderboard**: One-based upcoming over predictions (`0-5`, `6-10`, `11+`), transactional locking on the first delivery (including wides/no-balls), idempotent settlement (`10` exact, `3` adjacent, `0` opposite), and deterministic tie-breaking.
- **Real-Time AI-Moderated Fan Chat**: Atomic Redis sliding-window rate limiter (5 msgs / 10s / user / match → HTTP `429`) and fail-closed English/Hindi/Hinglish moderation (→ HTTP `422`).
- **Grounded AI Cricket Intelligence**:
  - Non-blocking asynchronous commentary worker with batching, exponential retries, and clearly labeled factual fallback.
  - Tool-based **Ask the Match** Q&A executing approved PostgreSQL stats tools with server-rendered templates and prompt-injection protection.
  - Three-highlight **AI Innings Summary** (G2) generated on innings completion.
- **Multi-Instance Scaling (G1)**: Redis leader lock for single active simulator + Transactional Outbox + Redis Pub/Sub cross-instance broadcast + Nginx reverse proxy profile.
- **Bonus Enhancements**: Installable PWA with IndexedDB offline scorecard, VAPID Web Push wicket notifications, and Voice Ask the Match.

## Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript (strict), Tailwind CSS, Framer Motion, Lucide React, TanStack Query, Zustand, React Hook Form, Zod, Recharts
- **Backend**: Node.js 22, NestJS 10, TypeScript, native `ws`, Prisma 5, PostgreSQL 16, Redis 7 (`ioredis`), JWT + `bcryptjs`, Swagger/OpenAPI
- **Infra & Testing**: Docker, Docker Compose, Nginx, GitHub Actions, Jest, Supertest, native `ws` load test script

## Quick Start (Local Development)

```bash
# 1. Install dependencies (pnpm >= 9)
pnpm install

# 2. Copy environment variables
cp .env.example .env

# 3. Start PostgreSQL & Redis
docker compose up -d postgres redis

# 4. Generate Prisma client, push/migrate schema, and seed demo match
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. Start API (http://localhost:4000) and Web (http://localhost:3000)
pnpm dev
```

API docs (Swagger): `http://localhost:4000/api/docs`  
Health endpoint: `http://localhost:4000/api/health`  
Native WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

## Multi-Instance Scaling Profile (G1)

```bash
docker compose -f infrastructure/docker-compose.scale.yml up --build
```

Unified Nginx gateway runs at `http://localhost:8080`, load balancing `/api/*` and `/ws` across `api-1` and `api-2` sharing PostgreSQL and Redis Pub/Sub.

## Useful Commands

```bash
pnpm run build:packages   # Build shared-types, validation, config
pnpm run lint             # Lint API & Web
pnpm run typecheck        # Strict TypeScript check
pnpm run test             # Run unit tests
pnpm run test:e2e         # Run API contract tests (requires running Postgres)
pnpm run test:load        # Run 50-client native WebSocket load test
pnpm run build            # Full production build
```

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Mermaid system, ER, and replay sequence diagrams
- [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) — Phased architecture & decisions
- [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) — Exact REST & WebSocket contracts
- [`docs/UI_DESIGN_SYSTEM.md`](./docs/UI_DESIGN_SYSTEM.md) — Colour tokens, typography, layouts
- [`docs/EVALUATION_CHECKLIST.md`](./docs/EVALUATION_CHECKLIST.md) — Mandatory/G1/G2/Bonus tracker
- [`docs/LOAD_TEST_RESULTS.md`](./docs/LOAD_TEST_RESULTS.md) — Actual measured load test metrics
- [`WALKTHROUGH.md`](./WALKTHROUGH.md) — Technical walkthrough guide
- [`AI_USAGE.md`](./AI_USAGE.md) — AI assistance log

## Security Note

Never commit `.env`, API keys, JWT secrets, admin passwords, or private VAPID keys. See `.env.example` for all configuration placeholders.
