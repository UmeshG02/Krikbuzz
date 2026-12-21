# Krikbuzz Live — Cloud Deployment Review

## Mandatory Constraints Check
1. **Always-on process required**: The ball simulator ticks every ~2 seconds (`~43,200` balls/day) and the WebSocket hub (`/ws`) requires persistent TCP upgrades. **Do NOT deploy the API or WebSocket server as serverless functions or sleeping free tiers.**
2. **Unified public origin**: Evaluators access both `/api/*` and `/ws` from the submitted live origin. Ordinary frontend rewrites (e.g. Vercel `rewrites`) do **not** reliably support persistent native WebSocket upgrades.
3. **Availability target**: Must stay live independently through **January 31, 2027**.

## Recommended Architectures

### Option 1: Single Persistent Docker Host (AWS EC2 / DigitalOcean / Hetzner / Oracle ARM) — *Cleanest Contract Match*
- Runs `docker compose -f infrastructure/docker-compose.scale.yml up -d --build` (or single-API `docker-compose.yml` + Nginx + Let's Encrypt TLS).
- **Nginx (`infrastructure/nginx.conf`)** serves:
  - `/` → Next.js (`web:3000`)
  - `/api/*` → NestJS (`api-1:4000`, `api-2:4000`)
  - `/ws` → Native WebSocket Upgrade (`proxy_http_version 1.1`, `Upgrade`, `Connection "upgrade"`, `proxy_read_timeout 3600s`)
- Pros: Guaranteed unified origin, native `wss://` upgrade works identically to local, includes **G1 two-instance Redis Pub/Sub** out of the box, predictable flat cost.

### Option 2: Railway (API + Postgres + Redis) + Vercel (Frontend)
- Deploy `apps/api` using `railway.json` + `infrastructure/Dockerfile.api` (Alpine + `openssl` + auto `db push` + auto idempotent `seed.js` + `/api/health` check).
- Add managed **PostgreSQL** and **Redis** plugins in Railway.
- Deploy `apps/web` on Vercel setting:
  - `NEXT_PUBLIC_API_URL=https://<your-railway-domain>`
  - `NEXT_PUBLIC_WS_URL=wss://<your-railway-domain>/ws`
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public-key>`
- Configure `ALLOWED_ORIGINS=https://<your-vercel-domain>` on Railway.
- Note: Confirm evaluator contract allows separate API/WS host URL or front both with a Cloudflare/Nginx unified origin.

## Production Fixes Applied During Review
- **`infrastructure/Dockerfile.api`**:
  - Added `apk add --no-cache openssl` (required by Prisma query engine on `node:22-alpine`).
  - Copied `pnpm-lock.yaml` and switched to `--frozen-lockfile` for reproducible builds.
  - Compiled `prisma/seed.ts` → `apps/api/dist/seed.js` during build and chained it in `CMD` so fresh cloud databases automatically seed the `demo` match before booting the simulator.
  - Added container `HEALTHCHECK` hitting `/api/health`.
- **`.gitignore`**: Confirmed `.env`, `.env.local`, and `apps/api/.env` are excluded from Git.

## Required Production Environment Variables
Set these in your cloud dashboard (never commit them):
- `NODE_ENV=production`
- `PORT=4000`
- `DATABASE_URL` (managed Postgres)
- `REDIS_URL` & `REDIS_ENABLED=true` (managed Redis)
- `JWT_SECRET` (random >= 32 chars)
- `ADMIN_EMAIL` & `ADMIN_PASSWORD` (strong password >= 12 chars)
- `SIMULATOR_ENABLED=true` & `SIMULATOR_INTERVAL_MS=2000`
- `AI_PROVIDER` (`gemini` | `groq` | `openrouter`), `AI_API_KEY`, `AI_MODEL`
- `AI_MODERATION_FAIL_CLOSED=true`
- `ALLOWED_ORIGINS` (exact production web origin)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
