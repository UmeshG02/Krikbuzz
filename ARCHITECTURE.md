# Krikbuzz Live — Architecture

> Initial architectural design. Updated as each phase is implemented to reflect exact source files and functions.

## 1. System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        Web["Next.js Web App (App Router + PWA)"]
        WSClient["Native WS Clients / Load Tester"]
    end

    subgraph Edge["Unified Public Origin / Reverse Proxy"]
        Nginx["Nginx / Gateway (/api/* & /ws upgrade)"]
    end

    subgraph Cluster["API & Realtime Tier (Horizontally Scalable)"]
        API1["NestJS API + ws Instance A"]
        API2["NestJS API + ws Instance B"]
        Sim["Ball Simulator (Leader-Locked)"]
        AIWorker["Async AI Commentary, Summary & Push Worker"]
        Outbox["Transactional Outbox Relay"]
    end

    subgraph Data["Shared Data & Messaging"]
        PG[("PostgreSQL (Source of Truth)")]
        Redis[("Redis (Pub/Sub, Rate Limits, Leader Lock)")]
    end

    subgraph External["External Services"]
        LLM["AI Provider (Gemini / Groq / OpenRouter)"]
        Push["Web Push Services (VAPID)"]
    end

    Web -->|REST HTTPS| Nginx
    Web -->|WSS /ws| Nginx
    WSClient -->|WSS /ws| Nginx
    Nginx --> API1
    Nginx --> API2

    Sim -->|Single DB Transaction| PG
    Outbox -->|Poll unpublished events| PG
    Outbox -->|Publish| Redis
    Redis -->|Subscribe match:*| API1
    Redis -->|Subscribe match:*| API2
    API1 -->|Fan-out JSON frames| Web
    API2 -->|Fan-out JSON frames| Web

    API1 --> PG
    API2 --> PG
    API1 -->|Sliding Window Lua| Redis
    API2 -->|Sliding Window Lua| Redis

    AIWorker -->|Read pending jobs / Save results| PG
    AIWorker -->|Structured JSON| LLM
    AIWorker -->|Wicket alerts| Push
```

## 2. Database Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Prediction : submits
    User ||--o{ ChatMessage : posts
    User ||--o{ PushSubscription : owns

    Team ||--o{ Player : fields
    Team ||--o{ Match : "home / away"

    Match ||--o{ Innings : contains
    Match ||--o{ Ball : records
    Match ||--o{ Prediction : accepts
    Match ||--o{ OverResult : settles
    Match ||--o{ ChatMessage : hosts
    Match ||--o{ Commentary : annotates
    Match ||--o{ OutboxEvent : emits

    Innings ||--o{ Ball : comprises
    Innings ||--o| InningsSummary : summarizes
    Ball ||--o| Commentary : describes

    User {
        string id PK
        string name
        string email UK
        string passwordHash
        string role
        datetime createdAt
    }

    Match {
        string id PK
        string name
        string homeTeamId FK
        string awayTeamId FK
        int currentCycle
        int currentInningsId
        int latestSeq
        string status
    }

    Innings {
        string id PK
        string matchId FK
        int matchCycle
        int inningsId UK
        int displayInnings
        int runs
        int wickets
        int legalBalls
        int extras
        int target
        string status
    }

    Ball {
        string id PK
        string matchId FK
        string inningsDbId FK
        int seq UK
        int inningsId
        int over
        int ballInOver
        string batterId FK
        string bowlerId FK
        int batRuns
        int extras
        int totalRuns
        boolean isLegal
        boolean isWicket
        json scoreboardSnapshot
        datetime createdAt
    }

    Prediction {
        string id PK
        string userId FK
        string matchId FK
        int inningsId
        int over
        string bucket
        string status
        int points
        datetime createdAt
        datetime settledAt
    }

    OverResult {
        string id PK
        string matchId FK
        int inningsId
        int over
        int totalRuns
        string actualBucket
        datetime completedAt
    }

    Commentary {
        string id PK
        string ballId FK
        string matchId FK
        int seq UK
        string text
        string fallbackText
        string status
        string provider
        int attempts
        datetime nextRetryAt
    }

    InningsSummary {
        string id PK
        string inningsDbId FK
        json highlights
        string status
        string provider
    }

    ChatMessage {
        string id PK
        string userId FK
        string matchId FK
        string text
        string moderationStatus
        datetime createdAt
    }

    OutboxEvent {
        string id PK
        string eventType
        string matchId FK
        int seq
        json payload
        string status
        int attempts
        datetime createdAt
    }

    PushSubscription {
        string id PK
        string userId FK
        string anonymousId
        string endpoint UK
        string p256dh
        string auth
    }
```

## 3. Race-Condition-Free WebSocket Replay Sequence

```mermaid
sequenceDiagram
    participant C as Client
    participant WS as WS Hub (replay buffer)
    participant DB as PostgreSQL
    participant PUB as Live Publisher (Redis/Local)

    C->>WS: Connect /ws?matchId=demo&since=105
    WS->>WS: Register connection in REPLAYING mode (bounded buffer)
    PUB-->>WS: Live ball seq=109 arrives during replay
    WS->>WS: Append seq=109 to connection buffer (do NOT send yet)
    WS->>DB: Read highWatermark = latestSeq (108)
    WS->>DB: SELECT balls WHERE matchId='demo' AND seq > 105 AND seq <= 108 ORDER BY seq ASC
    DB-->>WS: Returns balls 106, 107, 108
    WS->>C: Send 106, 107, 108 (in order)
    WS->>WS: Merge buffered events (seq > 108), dedupe by seq, sort ASC
    WS->>C: Send 109
    WS->>WS: Transition connection to LIVE mode
    PUB-->>WS: Live ball seq=110
    WS->>C: Send 110
    Note over C: Client tracks lastContiguousSeq & detects any gap
```

## 4. Ball Simulator & Outbox Flow

```mermaid
flowchart TD
    Tick["Interval Tick (~2000ms)"] --> Guard{"Tick in flight or not leader?"}
    Guard -->|Yes| Skip["Skip tick safely"]
    Guard -->|No| Tx["Prisma Interactive Transaction"]
    Tx --> Load["Load demo match + active innings + current players"]
    Load --> Gen["CricketEngine.generateNextDelivery()"]
    Gen --> LockPred["If first ball of over: lock predictions for (inningsId, over)"]
    LockPred --> SaveBall["Insert Ball (unique matchId, seq) + Update Innings/Match/Player stats"]
    SaveBall --> OverEnd{"Over completed?"}
    OverEnd -->|Yes| Settle["Upsert OverResult & settle predictions idempotently"]
    OverEnd -->|No| InningsCheck
    Settle --> InningsCheck{"Innings complete?"}
    InningsCheck -->|Yes| FinishInn["Cancel incomplete-over predictions; enqueue InningsSummary; start 2nd innings or new match cycle"]
    InningsCheck -->|No| Enqueue
    FinishInn --> Enqueue["Insert Commentary job (PENDING) + OutboxEvent (PENDING) + Wicket push job"]
    Enqueue --> Commit["Commit Transaction"]
    Commit --> Publish["Publish to Redis Pub/Sub & local WS Hub; mark OutboxEvent PUBLISHED"]
```

## 5. Prediction Locking & Settlement Guarantees

- **Uniqueness**: Database unique constraint `@@unique([userId, matchId, inningsId, over])`.
- **Upcoming Over**: Predictions are accepted only for the upcoming unlocked over (`over === nextOver`).
- **One-based API**: Overs are exposed as 1-based integers (`1..20`).
- **Atomic Lock**: The moment the first delivery of over `N` (including wides/no-balls) is generated inside the simulator transaction, all predictions for `(matchId, inningsId, N)` move to `LOCKED` and the innings records `currentOverLocked >= N`. Any concurrent prediction request inside its own transaction checks the match state and rejects late submissions with HTTP 409/400.
- **Exact Scoring Matrix**:
  - Exact bucket: `10` points
  - Adjacent bucket ("next one"): `3` points (`0-5` ↔ `6-10`, `6-10` ↔ `11+`)
  - Non-adjacent (`0-5` vs `11+`): `0` points
- **Incomplete Over**: If an innings ends mid-over (all out or target chased), unsettled predictions for that incomplete over are marked `CANCELLED` (`0` points) so fans aren't unfairly penalized.

## 6. AI Architecture

### Non-Blocking Commentary
1. Ball commits and broadcasts immediately with a deterministic factual `fallbackText` (`source: "fallback"`).
2. A persistent `Commentary` row is inserted with `status = PENDING`.
3. The background worker batches pending rows (bounded concurrency), calls the configured AI provider with strict anti-hallucination delivery facts (no invented shot types, crowd, or weather), validates the output, updates `status = READY` (`source: "ai"`), and broadcasts a `commentary` WebSocket frame.
4. On provider failure or timeout, exponential backoff retries up to `maxAttempts`, keeping factual fallback visible and clearly labeled.

### Grounded Ask the Match
1. Validate length and reject obvious prompt-injection patterns (instructions override, key extraction, score tampering).
2. Classify question intent into one of the approved server-side tools:
   - `get_match_score`
   - `get_top_scorer`
   - `get_top_wicket_taker`
   - `get_batting_scorecard`
   - `get_bowling_scorecard`
   - `get_recent_deliveries`
   - `get_over_summary`
   - `get_boundary_statistics`
   - `get_required_run_rate`
   - `get_prediction_leaderboard`
3. Execute the approved tool via Prisma against PostgreSQL at a captured snapshot `seq`.
4. Render numeric answers from deterministic server templates populated directly from verified DB facts; optionally use the AI provider to polish phrasing while validating every number/name appears in the verified payload.
5. Out-of-scope or insufficient-data questions return: `"I don't have enough match data to answer that question."`

### Chat Moderation (Fail-Closed)
1. Deterministic pre-check catches obvious severe English/Hindi/Hinglish abuse patterns and spam bursts.
2. AI moderation classifies `{ allowed, category, reason }` as strict JSON.
3. If rejected → HTTP `422 Unprocessable Entity` (not stored in public chat, not broadcast).
4. If the AI moderation provider is unavailable → fail safely with HTTP `503 Service Unavailable` instead of allowing unchecked messages through.

## 7. Security Design

- Password hashing with `bcryptjs` (cost factor 12) or Argon2id; hashes never leave the database layer.
- JWT HS256 signed with strong environment `JWT_SECRET`, configurable expiration.
- Signup always hardcodes `role: "fan"`, ignoring any client-supplied role.
- Admin account seeded strictly via `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables.
- Restrictive CORS from `ALLOWED_ORIGINS`.
- Security headers via `helmet`.
- Redis Lua script for atomic sliding-window chat rate limiting (5 msgs / 10s / user / match → HTTP `429`).
- Login & Ask endpoint rate limiting.
- Strict DTO validation via Zod + NestJS pipes; React renders chat text safely without `dangerouslySetInnerHTML`.
- Parameterized queries via Prisma everywhere; zero raw string SQL interpolation.
- WebSocket payload validation, origin check (configurable), connection cap, heartbeat timeout, and bounded replay/send buffers.

## 8. Failure Handling & Scaling Trade-offs

- **PostgreSQL restarts**: Simulator stops accepting ticks until DB reconnects, then resumes seamlessly from `Match.latestSeq` and active `Innings` state.
- **Redis outage**: Rate limiter fails cleanly or uses local fallback (documented), Pub/Sub disconnects trigger automatic reconnect, and Outbox relay replays unpublished events once Redis returns; reconnecting clients catch up via PostgreSQL `GET /api/matches/:id/balls?since=...`.
- **Two API instances (G1)**: Redis leader lock (`SET key val NX PX ttl`) ensures only one instance runs the simulator tick at a time. Database unique constraint `(match_id, seq)` provides a hard second safety net.
- **At 100,000 concurrent fans (discussion)**: Bottlenecks appear in per-socket memory/TLS buffers, OS file descriptors (`ulimit -n`), outbound bandwidth on fan-out bursts, replay DB read spikes during rolling deploys, and slow client buffers. Next-step mitigations include dedicated WS gateway pods behind L4/L7 load balancer, horizontal Redis Cluster / NATS JetStream, read replicas + short-TTL snapshot cache for replay, binary/compressed delta frames, and edge pub/sub.
