# Krikbuzz Live — API & WebSocket Contract Specification

All mandatory endpoints, HTTP methods, request payloads, and response fields below must remain exact. Additional endpoints are additive and never break these contracts.

## 1. Base URLs

- Local REST API: `http://localhost:4000/api`
- Local WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`
- Production: Unified origin proxying `/api/*` and `/ws` with native WebSocket Upgrade support.

## 2. REST Endpoints

### `GET /api/health`
Public.
- **Response `200 OK`**:
```json
{
  "status": "ok"
}
```
(Additional diagnostic health details are exposed at `GET /api/health/details` for ops/admin monitoring without changing `/api/health`.)

### `POST /api/auth/signup`
Public. Always assigns `role: "fan"` regardless of any role field in the request body.
- **Request**:
```json
{
  "email": "fan@example.com",
  "password": "SecurePassword123!",
  "name": "Cricket Fan"
}
```
- **Response `201 Created`**:
```json
{
  "token": "jwt-token",
  "user": {
    "id": "user-id",
    "email": "fan@example.com",
    "name": "Cricket Fan",
    "role": "fan"
  }
}
```
- **Errors**: `400` validation error, `409` duplicate email, `429` rate limit.

### `POST /api/auth/login`
Public.
- **Request**:
```json
{
  "email": "fan@example.com",
  "password": "SecurePassword123!"
}
```
- **Response `200 OK`**: Same `{ token, user }` contract as signup.
- **Errors**: `401` invalid credentials, `429` rate limit.

### `GET /api/matches`
Public. Returns available matches, always including a match whose `id` is exactly `"demo"`.
- **Response `200 OK`**:
```json
{
  "matches": [
    {
      "id": "demo",
      "name": "Mumbai Strikers vs Bengaluru Blasters",
      "status": "live",
      "isSimulated": true,
      "latestSeq": 106,
      "currentCycle": 1,
      "currentInningsId": 1,
      "displayInnings": 1,
      "homeTeam": { "id": "...", "name": "Mumbai Strikers", "shortName": "MST", "color": "#38BDF8" },
      "awayTeam": { "id": "...", "name": "Bengaluru Blasters", "shortName": "BBL", "color": "#10B981" },
      "scoreboard": {}
    }
  ]
}
```

### `GET /api/matches/:id/balls?since=105`
Public. Returns **every** persisted delivery with `seq > since`, sorted in ascending `seq` order. Never truncates historical deliveries.
- **Query**: `since` (optional non-negative integer, defaults to `0`).
- **Response `200 OK`**:
```json
{
  "balls": [
    {
      "id": "...",
      "matchId": "demo",
      "seq": 106,
      "innings": 1,
      "displayInnings": 1,
      "over": 4,
      "ballInOver": 2,
      "batter": "Aarav Kulkarni",
      "bowler": "Rohan Nair",
      "runs": 4,
      "batRuns": 4,
      "extras": 0,
      "extraType": null,
      "isLegal": true,
      "isWicket": false,
      "wicketType": null,
      "description": "4 runs",
      "scoreboard": { "runs": 38, "wickets": 1, "overs": "4.2", "runRate": 8.77 },
      "commentary": null,
      "timestamp": "2026-12-21T07:00:00.000Z"
    }
  ]
}
```

### `POST /api/matches/:id/predictions`
Auth required: `Authorization: Bearer <token>`.
- **Request**:
```json
{
  "innings": 1,
  "over": 3,
  "bucket": "6-10"
}
```
Allowed `bucket` values: `"0-5"`, `"6-10"`, `"11+"`.
`over` is **1-based** (`1..20`). `innings` refers to the active `inningsId` (monotonic across cycles; UI also displays `displayInnings`).
- **Response `201 Created`**: Created prediction object (`id`, `matchId`, `innings`, `over`, `bucket`, `status`, `points`, `createdAt`).
- **Errors**: `400` invalid bucket/over, `401` unauthenticated, `409` duplicate prediction or over already locked/started.

### `GET /api/matches/:id/leaderboard`
Public. Computed strictly from settled predictions in PostgreSQL.
- **Tie-breaker**: `totalPoints DESC`, `exactCount DESC`, `correctCount DESC`, `accuracy DESC`, `earliestSettledAt ASC`, `userId ASC`.
- **Response `200 OK`**:
```json
{
  "matchId": "demo",
  "updatedAt": "2026-12-21T07:00:00.000Z",
  "leaderboard": [
    {
      "rank": 1,
      "userId": "...",
      "name": "Cricket Fan",
      "points": 23,
      "totalPredictions": 3,
      "exactPredictions": 2,
      "correctPredictions": 3,
      "accuracy": 100
    }
  ]
}
```

### `POST /api/matches/:id/chat`
Auth required: `Authorization: Bearer <token>`.
- **Request**:
```json
{
  "text": "What a brilliant shot!"
}
```
- **Response `201 Created`**: Persisted chat message object.
- **Errors**:
  - `400` empty or overly long message.
  - `401` unauthenticated.
  - `422 Unprocessable Entity` abusive/moderated-out message (`{ error, category, reason }`).
  - `429 Too Many Requests` exceeded 5 messages per 10 seconds per user per match (`Retry-After` header included).
  - `503 Service Unavailable` AI moderation provider unavailable (fail-closed).

### `POST /api/matches/:id/ask`
Public with abuse protection and rate limits.
- **Request**:
```json
{
  "question": "Who is the top scorer?"
}
```
- **Response `200 OK`**:
```json
{
  "answer": "Aarav Kulkarni is the top scorer with 42 runs off 26 balls (SR 161.5).",
  "grounded": true,
  "toolUsed": "get_top_scorer",
  "snapshotSeq": 106,
  "timestamp": "2026-12-21T07:00:00.000Z"
}
```
If data is insufficient: `"I don't have enough match data to answer that question."`

### `POST /api/matches/:id/simulate`
Auth required: `Authorization: Bearer <admin-token>` with `role === "admin"`.
- **Optional Request Body**: `{ "action": "step" | "start" | "pause" | "resume" | "next_over" | "reset_cycle" }` (defaults to `"step"` — generating one immediate delivery).
- **Errors**: `401` unauthenticated, `403` authenticated non-admin (`fan`).

## 3. Native WebSocket Protocol

Endpoint: `/ws?matchId=demo&since=105` (raw `ws`, **no Socket.IO framing**).

### Ball Event
```json
{
  "type": "ball",
  "matchId": "demo",
  "seq": 106,
  "innings": 1,
  "displayInnings": 1,
  "over": 4,
  "ballInOver": 2,
  "runs": 4,
  "batRuns": 4,
  "extras": 0,
  "extraType": null,
  "isWicket": false,
  "wicketType": null,
  "isLegal": true,
  "batter": "Aarav Kulkarni",
  "bowler": "Rohan Nair",
  "description": "FOUR! Driven past the bowler.",
  "scoreboard": {
    "runs": 38,
    "wickets": 1,
    "overs": "4.2",
    "runRate": 8.77,
    "requiredRunRate": null,
    "target": null,
    "remainingBalls": 94,
    "extras": 2,
    "battingTeam": "Mumbai Strikers",
    "battingShort": "MST",
    "bowlingTeam": "Bengaluru Blasters",
    "bowlingShort": "BBL",
    "striker": { "name": "Aarav Kulkarni", "runs": 24, "balls": 14, "fours": 3, "sixes": 1, "strikeRate": 171.43 },
    "nonStriker": { "name": "Dev Mehta", "runs": 12, "balls": 12, "fours": 1, "sixes": 0, "strikeRate": 100 },
    "bowler": { "name": "Rohan Nair", "overs": "1.2", "runs": 14, "wickets": 1, "economy": 10.5 }
  },
  "timestamp": "2026-12-21T07:00:00.000Z"
}
```

### Additional Event Types
- `commentary`: `{ type: "commentary", matchId, seq, text, source: "ai" | "fallback", provider, timestamp }`
- `chat`: `{ type: "chat", matchId, message: { id, userId, name, text, createdAt } }`
- `leaderboard`: `{ type: "leaderboard", matchId, leaderboard: [...], timestamp }`
- `prediction_locked`: `{ type: "prediction_locked", matchId, innings, over, timestamp }`
- `prediction_result`: `{ type: "prediction_result", matchId, innings, over, totalRuns, actualBucket, timestamp }`
- `innings_summary`: `{ type: "innings_summary", matchId, innings, displayInnings, highlights: [string, string, string], source: "ai" | "fallback", timestamp }`
- `match_result`: `{ type: "match_result", matchId, winner, resultText, cycle, timestamp }`
- `match_reset`: `{ type: "match_reset", matchId, newCycle, newInningsId, homeTeam, awayTeam, timestamp }`
- `replay_complete`: `{ type: "replay_complete", matchId, highWatermark, replayedCount, timestamp }`
