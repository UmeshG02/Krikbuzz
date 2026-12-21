'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Cpu, Pause, Play, RefreshCw, Shield, StepForward, Users } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

interface AdminOverview {
  instanceId: string;
  simulator: {
    running: boolean;
    paused: boolean;
    intervalMs: number;
    ownerId: string;
    isLeader: boolean;
    lastTickAt: string | null;
    lastError: string | null;
  };
  match: {
    id: string;
    name: string;
    status: string;
    currentCycle: number;
    currentInningsId: number;
    latestSeq: number;
  } | null;
  metrics: {
    totalBalls: number;
    connectedClients: number;
    demoMatchClients: number;
    pendingCommentary: number;
    failedCommentary: number;
    pendingOutbox: number;
    totalUsers: number;
    totalPredictions: number;
    redisReady: boolean;
  };
  aiWorker: {
    configured: boolean;
    provider: string;
    model: string;
    totalRequests: number;
    totalFailures: number;
    lastError: string | null;
  };
  recentModerations: Array<{
    id: string;
    category: string;
    reason: string;
    allowed: boolean;
    provider: string;
    createdAt: string;
  }>;
}

export default function AdminDashboardPage() {
  const { user, token } = useAuthStore();
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, refetch } = useQuery({
    queryKey: ['admin-overview'],
    enabled: Boolean(token && user?.role === 'admin'),
    queryFn: () => apiFetch<AdminOverview>('/api/admin/overview', { token }),
    refetchInterval: 3000,
  });

  const trigger = async (action: 'step' | 'pause' | 'resume' | 'next_over' | 'reset_cycle') => {
    if (!token) return;
    setBusy(true);
    setActionMsg(null);
    try {
      await apiFetch('/api/matches/demo/simulate', {
        method: 'POST',
        token,
        body: JSON.stringify({ action }),
      });
      setActionMsg(`Action "${action}" executed successfully.`);
      await refetch();
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen flex flex-col bg-canvas">
        <Navbar />
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
            <Shield className="mx-auto h-8 w-8 text-rose-400" />
            <h1 className="mt-3 font-display text-2xl font-bold text-ink">Admin Access Required</h1>
            <p className="mt-1 text-xs text-muted">
              This dashboard is strictly protected by server-side admin role enforcement.
            </p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-ink">Operations Dashboard</h1>
            <p className="text-xs text-muted">
              Instance: {data?.instanceId || '—'} · Redis: {data?.metrics.redisReady ? 'Connected' : 'Fallback'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void trigger('step')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <StepForward className="h-3.5 w-3.5" />
              Next Ball
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void trigger('next_over')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-sky-500/50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sim Over
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void trigger(data?.simulator.paused ? 'resume' : 'pause')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-amber-500/50"
            >
              {data?.simulator.paused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" />
                  Pause
                </>
              )}
            </button>
          </div>
        </div>

        {actionMsg && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
            {actionMsg}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {(error as Error).message}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Total Balls (demo)', value: data?.metrics.totalBalls ?? 0, icon: Activity },
            { label: 'WS Clients', value: data?.metrics.connectedClients ?? 0, icon: Users },
            { label: 'Pending Commentary', value: data?.metrics.pendingCommentary ?? 0, icon: Cpu },
            { label: 'Latest Seq', value: data?.match?.latestSeq ?? 0, icon: Shield },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-line bg-card p-4">
              <card.icon className="h-4 w-4 text-emerald-400" />
              <div className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
                {card.value}
              </div>
              <div className="text-[11px] text-muted">{card.label}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-4 space-y-2 text-xs">
            <h2 className="text-sm font-bold text-ink">Simulator & AI Worker</h2>
            <p className="text-muted">
              Status:{' '}
              <strong className="text-emerald-400">
                {data?.simulator.running ? 'Running' : 'Paused'}
              </strong>{' '}
              (every {data?.simulator.intervalMs ?? 2000}ms)
            </p>
            <p className="text-muted">
              AI Provider:{' '}
              <strong className="text-ink">{data?.aiWorker.provider || '—'}</strong> (
              {data?.aiWorker.model || '—'})
            </p>
            <p className="text-muted">
              AI Requests: {data?.aiWorker.totalRequests ?? 0} · Failures:{' '}
              {data?.aiWorker.totalFailures ?? 0}
            </p>
            <p className="text-muted">Pending Outbox Events: {data?.metrics.pendingOutbox ?? 0}</p>
            {data?.simulator.lastError && (
              <p className="text-rose-400">Last Simulator Error: {data.simulator.lastError}</p>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-card p-4">
            <h2 className="mb-2 text-sm font-bold text-ink">Recent Moderation Activity</h2>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {!data || data.recentModerations.length === 0 ? (
                <p className="text-xs text-muted">No moderation events recorded yet.</p>
              ) : (
                data.recentModerations.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate pr-2 text-ink">
                      <strong className={m.allowed ? 'text-emerald-400' : 'text-rose-400'}>
                        {m.allowed ? 'ALLOW' : 'BLOCK'}
                      </strong>{' '}
                      [{m.category}] {m.reason}
                    </span>
                    <span className="shrink-0 text-muted">{m.provider}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
