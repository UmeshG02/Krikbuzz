# Krikbuzz Live

> **Every Ball. Every Moment. Live.**

A production-ready, mobile-first real-time cricket match centre built with **Next.js (App Router)**, **NestJS**, **Prisma + PostgreSQL**, **Redis Pub/Sub**, and **native WebSockets (`ws`)**.

## Live Deployment

- **Website (Home):** https://krikbuzz-live-coral.vercel.app/
- **Live Match Centre (`demo`):** https://krikbuzz-live-coral.vercel.app/match/demo
- **API Health:** https://krikbuzzapi-production.up.railway.app/api/health
- **Swagger API Docs:** https://krikbuzzapi-production.up.railway.app/api/docs
- **Native WebSocket:** `wss://krikbuzzapi-production.up.railway.app/ws?matchId=demo&since=0`

## Demo Test Login (Non-Admin Fan Account)

You can view the live `demo` match without logging in. To test predictions, leaderboard highlighting, and fan chat:

- **Email:** `fan@krikbuzz.live`
- **Password:** `FanPassword123!`
- **Role:** `fan` *(or register a new account at `/signup`)*

*(Admin credentials are never published; admin access is seeded exclusively via `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables.)*

## Feature Status

| ID | Feature | Local Verified | Live Status | Notes |
|---|---|---|---|---|
| M1 | Signup, login & server-enforced roles (`fan`/`admin`) | ✅ E2E PASS | ✅ Deployed | Signup always forces `fan`; admin-only `/simulate` (`401`/`403`/`200`) |
| M2 | Persistent sequenced balls & scorecard (`demo`) | ✅ Unit + Live | ✅ Live | ~2s auto-simulator, monotonic `seq`, auto innings/cycle rotation |
| M3 | Native `/ws` fan-out & race-safe reconnect replay | ✅ 50-client load test | ✅ Live (`wss://`) | 50/50 clients, 0 missing, 0 dupes, 0 OOO, 57.2ms avg / 77ms P95 |
| M4 | Over predictions, locking, uniqueness & leaderboard | ✅ Unit + E2E | ✅ Deployed | Buckets `0-5`, `6-10`, `11+`; scoring `10`/`3`/`0`; transactional lock |
| M5 | Fan chat, Redis rate limit (`5/10s → 429`) & moderation (`422`) | ✅ E2E PASS | ✅ Deployed | Deterministic safety active; set `AI_API_KEY` + `AI_MODERATION_FAIL_CLOSED=true` for full LLM moderation |
| M6 | Non-blocking commentary & grounded Ask the Match | ✅ Unit + E2E + Live | ✅ Live | 10 approved DB tools + prompt-injection refusal; factual fallback labeled `Factual` until `AI_API_KEY` is added |
| M7 | Responsive mobile-first UI, filters, dual-innings analytics & a11y | ✅ Lint + Build | ✅ Live | Dark/light theme, feed filters, over cards, chase worm & CRR/RRR charts |
| G1 | Two API/WS instances with Redis Pub/Sub | ✅ 2-instance test | Config ready | `api-1` & `api-2` delivered identical `seq 1951..1955` with 0 duplicates |
| G2 | Three-highlight innings summary | ✅ Built | ✅ Deployed | Uses verified facts fallback until `AI_API_KEY` is configured |
| B1 | Offline PWA scorecard (manifest, SW, IndexedDB) | ✅ Built | ✅ Deployed | Last verified scorecard cached offline; API/WS never cached |
| B2 | Wicket Web Push notifications (VAPID) | ✅ Configured | Ready | Browser opt-in toggle in scoreboard header |
| B3 | Voice Ask the Match (`SpeechRecognition` + TTS) | ✅ Built | ✅ Deployed | Graceful fallback on unsupported browsers |

See [`docs/EVALUATION_CHECKLIST.md`](./docs/EVALUATION_CHECKLIST.md) and [`docs/LOAD_TEST_RESULTS.md`](./docs/LOAD_TEST_RESULTS.md) for full evidence.

## Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript (strict), Tailwind CSS, Framer Motion, Lucide React, TanStack Query, Zustand, React Hook Form, Zod, Recharts
- **Backend**: Node.js 22, NestJS 10, TypeScript, native `ws`, Prisma 5, PostgreSQL 16, Redis 7 (`ioredis`), JWT + `bcryptjs`, Swagger/OpenAPI
- **Infra & Testing**: Docker, Docker Compose, Nginx, GitHub Actions, Railway, Vercel, Jest, Supertest, native `ws` load test script

## Quick Start (Local Development)

```bash
# 1. Install dependencies (pnpm >= 9)
pnpm install

# 2. Copy environment variables
cp .env.example .env

# 3. Start PostgreSQL & Redis (Docker Compose maps Postgres to host port 5433)
docker compose up -d postgres redis

# 4. Generate Prisma client, push/migrate schema, and seed demo match
pnpm db:generate
pnpm --filter @krikbuzz/api db:push
pnpm db:seed

# 5. Start API (http://localhost:4000) and Web (http://localhost:3000)
pnpm dev
```

*(If running on Windows where port `4000` is occupied, change `PORT=4100` in `.env` and update `apps/web/.env.local`.)*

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
pnpm run test:e2e         # Run API contract tests (requires running Postgres + Redis)
pnpm run test:load        # Run 50-client native WebSocket load test
pnpm run build            # Full production build
```

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Mermaid system, ER, and replay sequence diagrams + trade-offs
- [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) — Phased architecture & decisions
- [`docs/API_CONTRACT.md`](./docs/API_CONTRACT.md) — Exact REST & WebSocket contracts
- [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) — Cloud deployment review & setup
- [`docs/UI_DESIGN_SYSTEM.md`](./docs/UI_DESIGN_SYSTEM.md) — Colour tokens, typography, layouts
- [`docs/EVALUATION_CHECKLIST.md`](./docs/EVALUATION_CHECKLIST.md) — Mandatory/G1/G2/Bonus tracker
- [`docs/LOAD_TEST_RESULTS.md`](./docs/LOAD_TEST_RESULTS.md) — Actual measured load test & G1 metrics
- [`WALKTHROUGH.md`](./WALKTHROUGH.md) — Technical walkthrough guide
- [`AI_USAGE.md`](./AI_USAGE.md) — AI assistance log

## Security Note

Never commit `.env`, API keys, JWT secrets, admin passwords, or private VAPID keys. See [`.env.example`](./.env.example) for all configuration placeholders.
