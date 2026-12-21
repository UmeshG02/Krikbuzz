'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, LogOut, Target, Trophy } from 'lucide-react';
import type { PredictionRecord } from '@krikbuzz/shared-types';
import { Navbar } from '@/components/Navbar';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

interface ProfileResponse {
  user: { id: string; email: string; name: string; role: string };
  stats: {
    points: number;
    rank: number | null;
    totalPredictions: number;
    settledPredictions: number;
    correctPredictions: number;
    exactPredictions: number;
    accuracy: number;
  };
  history: PredictionRecord[];
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, token, hydrated, clearAuth } = useAuthStore();

  useEffect(() => {
    if (hydrated && !user) {
      router.replace('/login');
    }
  }, [hydrated, user, router]);

  const { data, isLoading } = useQuery({
    queryKey: ['profile', user?.id],
    enabled: Boolean(token),
    queryFn: () => apiFetch<ProfileResponse>('/api/users/me/profile', { token }),
  });

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    clearAuth();
    router.push('/');
  };

  if (!user) return null;

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-6">
          <div>
            <h1 className="font-display text-3xl font-bold text-ink">{user.name}</h1>
            <p className="text-xs text-muted">{user.email} · Role: {user.role}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/match/demo"
              className="inline-flex h-9 items-center rounded-lg bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Back to Match
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-muted hover:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Points', value: data?.stats.points ?? 0, icon: Trophy, color: 'text-amber-400' },
            { label: 'Rank', value: data?.stats.rank ? `#${data.stats.rank}` : '—', icon: Award, color: 'text-sky-400' },
            { label: 'Accuracy', value: `${data?.stats.accuracy ?? 0}%`, icon: CheckCircle2, color: 'text-emerald-400' },
            {
              label: 'Correct',
              value: `${data?.stats.correctPredictions ?? 0}/${data?.stats.totalPredictions ?? 0}`,
              icon: Target,
              color: 'text-violet-400',
            },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-line bg-card p-4">
              <stat.icon className={`h-4 w-4 ${stat.color}`} />
              <div className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
                {isLoading ? '…' : stat.value}
              </div>
              <div className="text-[11px] text-muted">{stat.label}</div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-line bg-card overflow-hidden">
          <div className="border-b border-line bg-surface/60 px-4 py-3">
            <h2 className="text-sm font-bold text-ink">Prediction History</h2>
          </div>
          {!data || data.history.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">
              No predictions submitted yet. Head to the Match Centre to predict the next over!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase text-muted">
                    <th className="px-4 py-2.5">Innings / Over</th>
                    <th className="px-3 py-2.5">Pick</th>
                    <th className="px-3 py-2.5">Actual</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 tabular-nums">
                  {data.history.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-medium text-ink">
                        Inn {p.innings} · Over {p.over}
                      </td>
                      <td className="px-3 py-2.5 text-sky-300 font-semibold">{p.bucket}</td>
                      <td className="px-3 py-2.5 text-muted">
                        {p.actualRuns !== undefined && p.actualRuns !== null
                          ? `${p.actualRuns} (${p.actualBucket})`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-muted">{p.status}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-400">
                        {p.points !== null ? `+${p.points}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
