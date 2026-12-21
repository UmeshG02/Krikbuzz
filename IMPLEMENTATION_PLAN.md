# Krikbuzz Live — Implementation Plan

## 1. Objective

Build **Krikbuzz Live** — a production-ready, scalable, mobile-first real-time cricket match centre combining:
- An always-live simulated T20 cricket feed (`demo` match ID) with persistent sequenced ball history.
- Native WebSocket (`ws`) real-time fan-out with race-condition-free reconnect replay.
- Over-by-over run predictions with transactional locking, idempotent settlement, and live leaderboard.
- Real-time fan chat with Redis atomic sliding-window rate limiting and AI moderation.
- Non-blocking asynchronous AI commentary, grounded tool-based Ask the Match Q&A, and 3-highlight AI innings summaries.
- Multi-instance Redis Pub/Sub scaling (G1), offline PWA scorecard, wicket Web Push notifications, and voice Ask the Match.

## 2. Architecture Decisions (Plain English)

1. **Monorepo with pnpm workspaces (`apps/web`, `apps/api`, `packages/*`)**: Keeps frontend and backend cleanly separated while sharing exact TypeScript types, Zod validation schemas, and configuration defaults without publishing external packages.
2. **Modular NestJS monolith (not microservices)**: For a 5-day solo challenge, a single modular API codebase (`auth`, `matches`, `cricket-engine`, `simulator`, `realtime`, `predictions`, `leaderboard`, `chat`, `ai`, `notifications`, `admin`, `database`, `redis`, `health`) gives clean boundaries without distributed-systems overhead.
3. **PostgreSQL as the single source of truth**: Every ball, prediction, over result, chat message, commentary, innings summary, and outbox event is stored transactionally in PostgreSQL via Prisma. Redis is strictly for fast Pub/Sub fan-out, distributed rate limiting, and leader/lock coordination — never as durable storage.
4. **Native `ws` WebSocket server (not Socket.IO)**: The competition contract requires `/ws?matchId=demo&since=105` emitting raw JSON frames `{ "type": "ball", "seq": 106, ... }`. Mounting `ws` directly onto the NestJS HTTP server satisfies the contract exactly with minimal overhead.
5. **Monotonic global `seq` and `inningsId` on `demo`**: The public match ID stays `demo` forever. Across match cycles, `seq` never resets, and each innings gets a monotonically increasing numeric `inningsNumber` (stored as `inningsId` internally) while exposing `displayInnings` (`1` or `2`) for the UI. This guarantees unique constraints `(match_id, seq)` and `(user_id, match_id, innings, over)` never collide across cycles.
6. **Transactional Outbox + Redis Pub/Sub**: Simulator commits ball + match state + prediction lock/settlement + outbox event in one Prisma transaction. Only after commit does it publish to Redis Pub/Sub (or local hub directly when Redis is single-instance). Failed outbox publications are retried by a background relay.
7. **Provider-independent AI service with graceful fallback**: Supports Gemini, Groq, and OpenRouter via a single interface (`AiProvider`). Live score updates never await AI calls. Ask the Match executes approved PostgreSQL statistics tools and renders factual numbers from server templates so the LLM cannot hallucinate stats.

## 3. Monorepo Layout

```text
krikbuzz-live/
├── apps/
│   ├── web/                  # Next.js App Router (TypeScript strict, Tailwind, Framer Motion, TanStack Query, Zustand, Recharts)
│   └── api/                  # NestJS API + native ws + Prisma + Simulator + AI workers
├── packages/
│   ├── shared-types/         # Shared domain, API contract, and WebSocket event types
│   ├── validation/           # Shared Zod schemas (auth, predictions, chat, ask, simulate)
│   └── config/               # Shared constants (bucket scoring matrix, rate limits, simulator defaults)
├── infrastructure/           # Nginx reverse proxy config, Dockerfiles, multi-instance compose override
├── scripts/                  # Load-test helpers, contract smoke scripts, VAPID key generator
├── tests/
│   ├── contract/             # Mandatory API contract tests
│   ├── integration/          # WebSocket replay, multi-instance Redis, DB transaction tests
│   ├── e2e/                  # Playwright browser tests
│   └── load/                 # 50+ concurrent native ws client load test
├── docs/
│   ├── API_CONTRACT.md
│   ├── UI_DESIGN_SYSTEM.md
│   ├── TESTING_AND_RISK.md
│   ├── EVALUATION_CHECKLIST.md
│   └── LOAD_TEST_RESULTS.md
├── .github/workflows/ci.yml
├── docker-compose.yml
├── .env.example
├── ARCHITECTURE.md
├── IMPLEMENTATION_PLAN.md
├── PROGRESS.md
├── AI_USAGE.md
└── pnpm-workspace.yaml
```

## 4. Phase-wise Development Plan

### Phase 1 — Foundation (Monorepo, Schema, Auth, Health, Seed)
- Initialize pnpm monorepo and shared packages (`shared-types`, `validation`, `config`).
- Set up NestJS API (`apps/api`) with Prisma schema matching all required entities and unique constraints.
- Implement JWT authentication (`POST /api/auth/signup`, `POST /api/auth/login`), bcrypt password hashing, server-enforced `fan` role on signup, JWT & Roles guards, login abuse protection.
- Implement `GET /api/health` and secure environment validation.
- Create idempotent seed script for `demo` match (two original fictional T20 teams, full XI players each) and admin account from environment variables.
- Write unit and API contract tests for auth, RBAC, and health.

### Phase 2 — Cricket Engine, Simulator, and Native WebSocket
- Build deterministic, pure-TypeScript `cricket-engine` (legal ball counting, wides, no-balls, bye/leg-bye extras, strike rotation, over completion, wickets, invalid-combination prevention, batting/bowling stats, partnerships, fall of wickets, chase target, RRR, match result).
- Build `simulator` service (auto-start on backend boot, ~2000ms interval, tick-overlap guard, advisory/Redis leader lock, auto innings/match cycle transition keeping `demo` and monotonic `seq`).
- Implement `GET /api/matches`, `GET /api/matches/:id/balls?since=N`, and admin-only `POST /api/matches/:id/simulate`.
- Implement native `ws` hub mounted at `/ws?matchId=...&since=...` with heartbeat ping/pong, backpressure/bounded buffers, and race-condition-free replay/live merge algorithm.
- Build WebSocket integration tests and 50-client load test script.

### Phase 3 — Predictions, Leaderboard, and Fan Chat
- Implement upcoming-over prediction window with transactional locking on first delivery (including illegal deliveries) of the over.
- Implement `POST /api/matches/:id/predictions` (one-based over numbers, buckets `0-5`, `6-10`, `11+`, uniqueness `(user_id, match_id, innings, over)`).
- Implement idempotent settlement with exact scoring matrix (`10` exact, `3` adjacent, `0` opposite) and cancellation of unsettled predictions if innings ends mid-over.
- Implement `GET /api/matches/:id/leaderboard` with deterministic tie-breaking and live broadcast updates.
- Implement `POST /api/matches/:id/chat` and `GET /api/matches/:id/chat` with Redis atomic sliding-window rate limiter (5 msgs / 10s / user / match → HTTP 429) and AI moderation (fail-closed, HTTP 422 on abusive content, English/Hindi/Hinglish coverage).
- Write unit, integration, and contract tests.

### Phase 4 — AI Intelligence and Frontend Match Centre
- Build provider-independent AI module (`Gemini`, `Groq`, `OpenRouter` adapters) with timeouts, retries, structured JSON parsing, and prompt-injection guards.
- Implement non-blocking persistent commentary job queue with batching, exponential retry backoff, factual fallback clearly marked as fallback, and `commentary` WebSocket broadcast.
- Implement grounded `POST /api/matches/:id/ask` with controlled intent classification, approved PostgreSQL statistics tools, server-rendered numeric templates, snapshot sequence metadata, and safe refusal (`"I don't have enough match data to answer that question."`).
- Implement `innings_summary` generator (exactly 3 grounded highlights) on innings completion.
- Build complete Next.js App Router UI:
  - Home landing page (live score preview, recent balls, overview, CTAs).
  - Live Match Centre (desktop 3-column layout, mobile sticky scoreboard + scrollable tabs + bottom nav).
  - Tabs: Live, Scorecard, Commentary, Analytics (Recharts), Predictions, Leaderboard, Fan Chat, Ask AI.
  - Auth pages (`/login`, `/signup`), User Profile (`/profile`), Admin Dashboard (`/admin`).
  - Dark mode default + light mode toggle, Framer Motion animations honoring `prefers-reduced-motion`, full accessibility & skeleton/error/offline states.

### Phase 5 — Scaling (G1), Bonus Features, Tests, and Deployment Prep
- Implement Redis Pub/Sub cross-instance fan-out + durable outbox relay + multi-instance Docker Compose profile (`infrastructure/docker-compose.scale.yml`).
- Implement PWA (manifest, icons, service worker, IndexedDB offline scorecard & recent deliveries).
- Implement Web Push wicket notifications (VAPID keys, opt-in/out UI, background worker, expired subscription cleanup).
- Implement Voice Ask the Match (browser SpeechRecognition + edit before send + optional SpeechSynthesis).
- Run contract, unit, integration, Playwright E2E, and 50+ concurrent WebSocket load tests; save actual results in `docs/LOAD_TEST_RESULTS.md`.
- Prepare production deployment configs (Dockerfiles, Nginx WS reverse proxy, GitHub Actions CI, `WALKTHROUGH.md`, `README.md`).
- **Ask user approval before deploying or spending on any cloud resources.**

## 5. Verification Strategy

After every phase:
- Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, and phase-relevant tests.
- Fix root causes rather than suppressing errors.
- Record verified vs pending items honestly in `PROGRESS.md` and `docs/EVALUATION_CHECKLIST.md`.
- Present a concise phase summary with files changed, actual test results, security notes, walkthrough points, and suggested Git commit message.
