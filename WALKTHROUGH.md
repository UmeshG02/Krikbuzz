# Krikbuzz Live — Technical Code Walkthrough Guide

Use this guide to walk through the exact implemented source files during the technical evaluation.

## Module Map

| Module | Key Files | Purpose |
|---|---|---|
| Shared Packages | `packages/config/src/index.ts`, `packages/shared-types/src/index.ts`, `packages/validation/src/index.ts` | Single source of truth for scoring matrix, rate limits, API/WS types, and Zod schemas |
| Auth & RBAC | `apps/api/src/auth/auth.service.ts`, `auth.controller.ts`, `jwt.strategy.ts`, `guards.ts` | bcrypt hashing, JWT signing, hardcoded `fan` role on signup, `RolesGuard` for admin endpoints |
| Cricket Engine | `apps/api/src/cricket-engine/cricket-engine.ts` | Pure deterministic T20 scoring rules (legal balls, wides/no-balls, strike rotation, overs, run rate, invalid-dismissal guards) |
| Simulator | `apps/api/src/simulator/simulator.service.ts` | Auto-start ~2s loop, single-flight guard, Redis leader lock, single Prisma transaction for ball + prediction lock/settlement + outbox + cycle rotation |
| Realtime Hub | `apps/api/src/realtime/realtime.gateway.ts`, `outbox-relay.service.ts` | Native `ws` server at `/ws`, single-serialization fan-out, heartbeat, backpressure cap, race-condition-free replay buffer merge, Redis Pub/Sub |
| Predictions | `apps/api/src/predictions/predictions.service.ts` | Transactional lock check (`input.over <= innings.currentOverLocked`), uniqueness via `@@unique([userId, matchId, inningsId, over])` |
| Leaderboard | `apps/api/src/leaderboard/leaderboard.service.ts` | Server-computed from `SETTLED` predictions with deterministic tie-breaking |
| Chat & Rate Limit | `apps/api/src/chat/chat.service.ts`, `apps/api/src/redis/redis.service.ts` | Atomic Redis Lua sliding-window limiter (5 msgs / 10s → HTTP 429) + moderation check before persistence |
| AI Services | `apps/api/src/ai/ai-provider.service.ts`, `ai-moderation.service.ts`, `ai-commentary.worker.ts`, `ask-match.service.ts`, `ai-summary.worker.ts` | Multi-provider LLM adapter, fail-closed moderation (→ HTTP 422 / 503), batched async commentary with factual fallback, grounded tool-based Q&A |
| Frontend Socket | `apps/web/hooks/useMatchSocket.ts`, `apps/web/lib/offline-cache.ts` | Auto-reconnect exponential backoff + jitter, duplicate dedupe, gap recovery via `/balls?since=`, IndexedDB offline snapshot |
| UI Match Centre | `apps/web/app/match/[id]/page.tsx`, `apps/web/features/match-centre/*` | Desktop 3-column layout, mobile sticky scoreboard + bottom nav, Recharts analytics, Voice Ask AI |

## Key Engineering Answers

### 1. How do we prevent replay/live race conditions on reconnect?
In `apps/api/src/realtime/realtime.gateway.ts` (`handleConnection` & `executeRaceSafeReplay`):
1. Immediately register the client in `mode = 'replaying'` so incoming live events push into `client.replayBuffer` instead of overtaking replay.
2. Read `highWatermark = match.latestSeq` from PostgreSQL and query all persisted balls `since < seq <= highWatermark ORDER BY seq ASC`.
3. Send those rows, then drain `client.replayBuffer` filtering `ev.seq > client.lastSentSeq`, deduplicating via a `Map<number, BallEvent>`, and sorting ascending.
4. Flip `client.mode = 'live'` and emit `replay_complete`.

### 2. How do we prevent duplicate balls or duplicate points?
- **Balls**: Single-flight `tickInFlight` flag + Redis leader lock (`SET NX PX`) in `SimulatorService.runTick` + PostgreSQL `@@unique([matchId, seq])` constraint on `balls`.
- **Predictions**: `@@unique([userId, matchId, inningsId, over])` prevents duplicates; settlement uses `updateMany({ where: { id: pred.id, status: { in: ['PENDING', 'LOCKED'] } } })` so re-running settlement can never award points twice.

### 3. Why is commentary async and how do we prevent AI hallucinations?
- In `SimulatorService.runTick`, a ball commits and broadcasts immediately with deterministic factual `fallbackText` (`source: 'fallback'`). A `PENDING` row in `commentaries` is picked up later by `AiCommentaryWorker.processBatch()` so live latency never waits for the LLM.
- In `AskMatchService.answerQuestion()`, the LLM never writes SQL or invents numbers: intent maps to one of 10 approved TypeScript/Prisma tools, and numeric replies are formatted via server-side templates from verified DB data. Prompt-injection attempts are blocked by `isPromptInjectionAttempt()`.

### 4. What breaks first at 100,000 connected fans?
- Per-connection memory + TLS buffers and OS file descriptor limits (`ulimit -n`).
- Outbound fan-out bandwidth spikes on every wicket/boundary burst.
- Replay DB read pressure if thousands reconnect simultaneously after a deploy.
- Slow-client send buffer bloat (mitigated today by `WS_MAX_BUFFERED_BYTES` disconnect).
- AI request quotas (43,200 balls/day at 2s interval — mitigated by batching in `AiCommentaryWorker`).
- **Next steps**: Dedicated WS gateway pods behind L4/L7 load balancing, Redis Cluster / NATS JetStream, PostgreSQL read replicas + short-TTL replay cache, and CDN/edge fan-out.
