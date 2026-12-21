# Krikbuzz Live — Load Test & Multi-Instance Results

All measurements below were actually executed against the running local stack (NestJS API + Prisma + PostgreSQL 16 + Redis 7 + native `ws`).

## Reproducible Command

```bash
WS_URL=ws://localhost:4100/ws API_URL=http://localhost:4100 CLIENTS=50 DURATION_SEC=22 node tests/load/ws-load.mjs
```

## Recorded Runs

| Date | Environment | Clients | Duration | Balls Seen | Missing | Duplicates | Out-of-Order | Avg (ms) | P95 (ms) | P99 (ms) | Max (ms) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2026-12-21 | Local Docker PG16 + Redis7, `api-1` (`:4100`) | **50/50** | 22s | 11 (`seq 1913..1923`) | **0** | **0** | **0** | **57.2** | **77.0** | **79.0** | 1606.0* |

*\*Max latency (`1606.0 ms`) corresponds to the 5 clients deliberately disconnected mid-run for `2500 ms` to test reconnect replay recovery; every reconnecting client recovered 100% of missed deliveries in strict ascending `seq` order with zero duplicates.*

## G1 Cross-Instance Redis Pub/Sub Verification

Two simultaneous API instances (`api-1` on `:4100` and `api-2` on `:4101`), both with `SIMULATOR_ENABLED=true`, sharing `krikbuzz-postgres` (`:5433`) and `krikbuzz-redis` (`:6379`):

```json
{
  "api1Seqs": [1951, 1952, 1953, 1954, 1955],
  "api2Seqs": [1951, 1952, 1953, 1954, 1955],
  "identicalCrossInstance": true,
  "dupesApi1": 0,
  "dupesApi2": 0
}
```

- Redis leader lock prevented duplicate simulator ticks.
- Redis Pub/Sub fanned out identical deliveries across both instances with zero duplicates and zero sequence gaps.
