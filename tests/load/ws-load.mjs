/**
 * Krikbuzz Live — 50+ Concurrent Native WebSocket Load & Replay Test
 *
 * Usage:
 *   WS_URL=ws://localhost:4000/ws API_URL=http://localhost:4000 CLIENTS=50 DURATION_SEC=25 node tests/load/ws-load.mjs
 *
 * Measures:
 * - Connected clients
 * - Expected vs received deliveries per client
 * - Missing / duplicate / out-of-order deliveries
 * - End-to-end delivery latency (avg / P95 / P99 / max)
 * - Mid-run reconnect + replay recovery
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let WebSocket;
try {
  WebSocket = require('ws');
} catch {
  WebSocket = require('../../apps/api/node_modules/ws');
}

const WS_URL = process.env.WS_URL || 'ws://localhost:4000/ws';
const API_URL = process.env.API_URL || 'http://localhost:4000';
const MATCH_ID = process.env.MATCH_ID || 'demo';
const CLIENTS = Number(process.env.CLIENTS || 50);
const DURATION_SEC = Number(process.env.DURATION_SEC || 25);

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function run() {
  console.log(`Starting load test: ${CLIENTS} clients, ${DURATION_SEC}s against ${WS_URL}`);

  const matchesRes = await fetch(`${API_URL}/api/matches`);
  const matchesData = await matchesRes.json();
  const demo = matchesData.matches.find((m) => m.id === MATCH_ID);
  const startSeq = demo ? demo.latestSeq : 0;
  console.log(`Baseline latestSeq for "${MATCH_ID}": ${startSeq}`);

  const clients = [];
  const globalSeqs = new Set();
  const latencies = [];
  let connectedCount = 0;
  let duplicates = 0;
  let outOfOrder = 0;

  for (let i = 0; i < CLIENTS; i++) {
    const state = {
      id: i,
      seqs: new Set(),
      lastSeq: startSeq,
      ws: null,
      reconnected: false,
    };
    clients.push(state);

    const openSocket = (since) => {
      const ws = new WebSocket(`${WS_URL}?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`);
      state.ws = ws;

      ws.on('open', () => {
        if (!state.reconnected) connectedCount += 1;
      });

      ws.on('message', (raw) => {
        const recvAt = Date.now();
        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        if (msg.type !== 'ball') return;

        if (state.seqs.has(msg.seq)) {
          duplicates += 1;
          return;
        }
        if (msg.seq < state.lastSeq) {
          outOfOrder += 1;
        }
        state.seqs.add(msg.seq);
        state.lastSeq = Math.max(state.lastSeq, msg.seq);
        globalSeqs.add(msg.seq);

        if (msg.timestamp) {
          const lat = recvAt - new Date(msg.timestamp).getTime();
          if (lat >= 0 && lat < 30_000) {
            latencies.push(lat);
          }
        }
      });
    };

    openSocket(startSeq);
    state.openSocket = openSocket;
  }

  // Mid-run reconnect replay check on 5 clients after ~8s
  setTimeout(() => {
    console.log('Triggering mid-run disconnect & replay on 5 clients...');
    for (let i = 0; i < Math.min(5, clients.length); i++) {
      const c = clients[i];
      const resumeFrom = c.lastSeq;
      c.reconnected = true;
      c.ws?.close();
      setTimeout(() => {
        c.openSocket(resumeFrom);
      }, 2500);
    }
  }, 8000);

  await new Promise((resolve) => setTimeout(resolve, DURATION_SEC * 1000));

  for (const c of clients) {
    c.ws?.close();
  }

  const expectedArr = Array.from(globalSeqs).sort((a, b) => a - b);
  let totalMissing = 0;
  for (const c of clients) {
    for (const seq of expectedArr) {
      if (!c.seqs.has(seq)) totalMissing += 1;
    }
  }

  const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const max = latencies.length ? Math.max(...latencies) : 0;

  console.log('\n=== LOAD TEST SUMMARY ===');
  console.log(`Connected clients:    ${connectedCount}/${CLIENTS}`);
  console.log(`Unique balls seen:    ${expectedArr.length} (seq ${expectedArr[0] ?? '-'}..${expectedArr[expectedArr.length - 1] ?? '-'})`);
  console.log(`Missing deliveries:   ${totalMissing}`);
  console.log(`Duplicate deliveries: ${duplicates}`);
  console.log(`Out-of-order events:  ${outOfOrder}`);
  console.log(`Avg latency (ms):     ${avg.toFixed(1)}`);
  console.log(`P95 latency (ms):     ${p95.toFixed(1)}`);
  console.log(`P99 latency (ms):     ${p99.toFixed(1)}`);
  console.log(`Max latency (ms):     ${max.toFixed(1)}`);
}

run().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
