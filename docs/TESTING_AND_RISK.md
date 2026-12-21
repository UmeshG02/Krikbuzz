# Krikbuzz Live — Testing Strategy & Risk Assessment

## 1. Testing Layers

1. **Unit Tests (Jest)**:
   - `cricket-engine`: legal balls, wides, no-balls, extras, run rate (including 0 balls), strike rotation, over completion, wickets, invalid combinations (e.g., no bowled on no-ball), innings transition, chase target, match reset.
   - `predictions`: bucket classification (`0-5`, `6-10`, `11+`), exact/adjacent/opposite scoring matrix (`10`/`3`/`0`), settlement idempotency.
   - `ai`: intent classification, prompt-injection rejection, grounded template rendering, moderation JSON validation, fallback commentary labeling.
   - `chat`: sliding-window rate limiter behavior.
2. **API Contract Tests (Jest + Supertest)**:
   - Every endpoint in `docs/API_CONTRACT.md` tested for exact paths, status codes (`200`, `201`, `400`, `401`, `403`, `409`, `422`, `429`), request/response shapes, role escalation prevention, `demo` match presence, ascending `since` ball history, duplicate/late prediction rejection, chat 422 & 429, grounded Ask the Match refusal.
3. **WebSocket Integration Tests**:
   - Native `ws` connection (no Socket.IO framing), multi-client fan-out, monotonic increasing `seq`, ordered delivery, disconnect + reconnect replay during active simulation, replay/live merge without overtaking or duplicates, slow client handling, restart recovery, and cross-instance Redis Pub/Sub broadcast (G1).
4. **Load Testing (`tests/load/ws-load.mjs`)**:
   - 50+ concurrent native `ws` clients against running `demo` simulator.
   - Measures connected clients, expected/received/missing/duplicate/out-of-order deliveries, avg/P95/P99/max latency, and mid-run reconnect replay recovery.
   - Results recorded strictly from actual executed runs in `docs/LOAD_TEST_RESULTS.md`.
5. **Browser E2E Tests (Playwright)**:
   - Signup, login, live score viewing without login, prediction submission, leaderboard display, fan chat, Ask the Match, admin route protection, mobile viewport layout (375px), offline scorecard fallback, reconnection indicator.

## 2. Risk Assessment & Mitigations

| Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| Replay/live WebSocket race condition drops or reorders balls | High | Medium | Server registers connection in `REPLAYING` mode with bounded buffer before querying `highWatermark`, sends DB rows `since < seq <= watermark`, then drains deduped buffered events `seq > watermark` before switching to `LIVE`. |
| Duplicate simulator ticks across restarts or multiple instances | High | Medium | Single-flight `inFlight` boolean guard + Redis distributed lock (`SET NX PX`) + PostgreSQL unique constraint `(match_id, seq)`. |
| Prediction accepted after over has already started | High | Medium | Transactional lock when the first ball (including illegal ball) of over `N` is generated; `POST /predictions` validates current unlocked over inside a DB transaction. |
| AI provider rate limit or outage blocks live scores | High | High | Commentary runs asynchronously from persistent DB job table with deterministic factual fallback clearly labeled as fallback; chat moderation fails closed (`503`) rather than allowing unchecked abuse. |
| LLM hallucinates match statistics | High | Medium | Ask the Match uses approved PostgreSQL tools + server-rendered numeric templates; LLM cannot run SQL or invent stats. |
| Secrets leaked in repo or client bundle | Critical | Low | `.env` gitignored, `.env.example` placeholders only, AI & DB & JWT secrets kept exclusively in `apps/api`. |
| Always-live DB growth (~43,200 balls/day at 2s) | Medium | Medium | Indexed queries `(match_id, seq)`, batched AI commentary, optional retention/compaction note documented without breaking `demo` monotonic `seq`. |
| Cross-origin WS blocked in production hosting | High | Medium | Reverse proxy / Nginx unified origin routing `/api/*` and `/ws` with explicit `Upgrade` headers; verify live contract after deployment. |
