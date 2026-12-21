# Krikbuzz Live — Evaluation Acceptance Checklist

> Status legend: `Pending` | `Built` | `Local Verified` | `Live Verified`

## Mandatory Requirements (M1–M7)

| ID | Requirement | Implementation Files | Test Coverage | Local Status | Live Status | Known Limitations | Evidence |
|---|---|---|---|---|---|---|---|
| M1 | Signup, login & server-enforced roles | `apps/api/src/auth/*`, `apps/web/app/login`, `apps/web/app/signup` | `apps/api/test/app.e2e-spec.ts` | **Local Verified** | Pending deploy | — | E2E PASS: signup forces `fan`, dup `409`, bad login `401`, simulate `401`/`403`/`200` |
| M2 | Persistent sequenced balls & correct scorecard (`demo`) | `apps/api/src/cricket-engine/*`, `apps/api/src/simulator/*`, `apps/api/src/matches/*` | `cricket-engine.spec.ts` (6/6), `app.e2e-spec.ts` | **Local Verified** | Pending deploy | — | Live match reached `seq 1955+` cleanly with ascending `since` replay |
| M3 | Native WebSocket fan-out & ordered reconnect replay | `apps/api/src/realtime/realtime.gateway.ts`, `apps/web/hooks/useMatchSocket.ts` | `tests/load/ws-load.mjs` | **Local Verified** | Pending deploy | — | 50/50 clients, 0 missing, 0 dupes, 0 out-of-order, 57.2ms avg / 77ms P95 |
| M4 | Prediction locking, uniqueness, scoring & leaderboard | `apps/api/src/predictions/*`, `apps/api/src/leaderboard/*` | `predictions.spec.ts` (2/2), `app.e2e-spec.ts` | **Local Verified** | Pending deploy | — | E2E PASS: auth `401`, bad bucket `400`, duplicate & locked `409`, leaderboard `200` |
| M5 | Realtime chat, rate limiting (5/10s→429) & AI moderation (→422) | `apps/api/src/chat/*`, `apps/api/src/redis/*`, `apps/api/src/ai/ai-moderation.service.ts` | `app.e2e-spec.ts` | **Local Verified** | Pending deploy | Add `AI_API_KEY` + `AI_MODERATION_FAIL_CLOSED=true` for full LLM moderation | E2E PASS: abuse→`422`, 6th msg/10s via Redis Lua→`429` |
| M6 | Non-blocking AI commentary & grounded Ask the Match | `apps/api/src/ai/ai-commentary.worker.ts`, `apps/api/src/ai/ask-match.service.ts` | `ask-match.spec.ts` (2/2), `app.e2e-spec.ts` | **Local Verified** | Pending deploy | Add `AI_API_KEY` to switch commentary from `Factual` fallback to LLM | Grounded answer + prompt-injection refusal PASS |
| M7 | Responsive UI, loading, empty, error & accessibility states | `apps/web/app/*`, `apps/web/features/match-centre/*` | Visual / build + lint + typecheck | **Local Verified** | Pending deploy | Playwright browser sweep optional | Upgraded `BallFeed` filters + inline over cards + dual-innings `AnalyticsPanel` |

## Good to Have (G1–G2)

| ID | Requirement | Implementation Files | Test Coverage | Local Status | Live Status | Known Limitations | Evidence |
|---|---|---|---|---|---|---|---|
| G1 | Two WebSocket instances with Redis Pub/Sub | `infrastructure/docker-compose.scale.yml`, `infrastructure/nginx.conf`, `outbox-relay.service.ts`, `redis.service.ts` | Live 2-instance test (`:4100` & `:4101`) | **Local Verified** | Pending deploy | — | `identicalCrossInstance: true`, `dupesApi1: 0`, `dupesApi2: 0` (`seq 1951..1955`) |
| G2 | Three-highlight AI innings summary | `apps/api/src/ai/ai-summary.worker.ts`, `ScorecardPanel.tsx` | Live cycle completion | **Local Verified** | Pending deploy | Uses verified facts fallback until `AI_API_KEY` is added | `build` PASS |

## Bonus Features

| ID | Requirement | Implementation Files | Test Coverage | Local Status | Live Status | Known Limitations | Evidence |
|---|---|---|---|---|---|---|---|
| B1 | Offline PWA scorecard (manifest, SW, IndexedDB) | `apps/web/public/manifest.json`, `sw.js`, `apps/web/lib/offline-cache.ts` | Production build | Built | Pending deploy | SW activates on production build / HTTPS | `next build` PASS |
| B2 | Wicket Web Push notifications (VAPID) | `apps/api/src/notifications/*`, `apps/web/components/PushToggle.tsx` | VAPID keys configured | **Local Configured** | Pending deploy | Requires browser notification permission click | `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` live in `.env` |
| B3 | Voice Ask the Match (SpeechRecognition + TTS) | `apps/web/features/match-centre/AskAiPanel.tsx` | Built & compiled | Built | Pending deploy | Graceful fallback on unsupported browsers | `next build` PASS |
