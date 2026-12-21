'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle2, Lock, Target, AlertCircle } from 'lucide-react';
import { PREDICTION_BUCKETS, type PredictionBucket } from '@krikbuzz/config';
import type { PredictionRecord, ScoreboardSnapshot } from '@krikbuzz/shared-types';
import { useAuthStore } from '@/stores/auth-store';
import { apiFetch, ApiError } from '@/lib/api';

const BUCKET_META: Record<PredictionBucket, { label: string; hint: string; color: string }> = {
  '0-5': {
    label: '0–5 runs',
    hint: 'Tight over / wicket threat',
    color: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  },
  '6-10': {
    label: '6–10 runs',
    hint: 'Steady rotation / 1 boundary',
    color: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  },
  '11+': {
    label: '11+ runs',
    hint: 'Big hitting over',
    color: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
  },
};

export function PredictionsPanel({
  matchId,
  scoreboard,
  isOffline,
}: {
  matchId: string;
  scoreboard: ScoreboardSnapshot | null;
  isOffline: boolean;
}) {
  const { user, token } = useAuthStore();
  const [selected, setSelected] = useState<PredictionBucket>('6-10');
  const [history, setHistory] = useState<PredictionRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const upcomingOver = scoreboard?.nextPredictableOver ?? null;
  const activeInningsId = scoreboard?.inningsId ?? 1;
  const existingForUpcoming = history.find(
    (h) => h.innings === activeInningsId && h.over === upcomingOver,
  );

  useEffect(() => {
    if (!token) {
      setHistory([]);
      return;
    }
    apiFetch<{ predictions: PredictionRecord[] }>(`/api/matches/${matchId}/predictions/me`, {
      token,
    })
      .then((res) => setHistory(res.predictions))
      .catch(() => {});
  }, [matchId, token, scoreboard?.currentOverLocked, scoreboard?.legalBalls]);

  const handleSubmit = async () => {
    if (!token || !upcomingOver || isOffline) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await apiFetch<PredictionRecord>(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          innings: activeInningsId,
          over: upcomingOver,
          bucket: selected,
        }),
      });
      setHistory((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setFeedback({
        type: 'ok',
        text: `Locked in ${selected} runs for Over ${upcomingOver}!`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to submit prediction right now.';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const settled = history.filter((h) => h.status === 'SETTLED');
  const correct = settled.filter((h) => (h.points ?? 0) > 0).length;
  const accuracy = settled.length > 0 ? Math.round((correct / settled.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-ink">Predict Next Over</h3>
          </div>
          {upcomingOver ? (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400 tabular-nums">
              Over {upcomingOver}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">
              <Lock className="h-3 w-3" />
              Closed
            </span>
          )}
        </div>

        <p className="mb-3 text-[11px] text-muted">
          Exact match: <strong className="text-emerald-400">10 pts</strong> · Adjacent bucket:{' '}
          <strong className="text-sky-300">3 pts</strong> · Locks on the first ball of the over.
        </p>

        {!user ? (
          <div className="rounded-xl border border-dashed border-line bg-surface/60 p-4 text-center">
            <p className="text-xs text-muted">Sign in to predict runs and climb the leaderboard.</p>
            <Link
              href="/login"
              className="mt-2.5 inline-flex h-8 items-center rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Log in to predict
            </Link>
          </div>
        ) : existingForUpcoming ? (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Prediction submitted for Over {upcomingOver}
            </div>
            <p className="mt-1 text-emerald-200/80">
              You picked <strong>{existingForUpcoming.bucket} runs</strong>. Points settle when Over{' '}
              {upcomingOver} completes.
            </p>
          </div>
        ) : upcomingOver ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              {PREDICTION_BUCKETS.map((bucket) => {
                const meta = BUCKET_META[bucket];
                const active = selected === bucket;
                return (
                  <motion.button
                    key={bucket}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setSelected(bucket)}
                    className={`rounded-xl border p-2.5 text-left transition-all ${
                      active
                        ? `${meta.color} ring-2 ring-emerald-400/50`
                        : 'border-line bg-surface/70 text-ink hover:border-slate-500'
                    }`}
                  >
                    <div className="font-display text-base font-bold tabular-nums">{meta.label}</div>
                    <div className="mt-0.5 text-[10px] opacity-80 leading-tight">{meta.hint}</div>
                  </motion.button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || isOffline}
              className="mt-3 flex h-10 w-full items-center justify-center rounded-xl bg-emerald-500 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              {isOffline
                ? 'Offline — predictions paused'
                : submitting
                  ? 'Locking prediction...'
                  : `Confirm ${selected} runs for Over ${upcomingOver}`}
            </button>
          </>
        ) : (
          <div className="rounded-xl bg-surface/70 p-3 text-center text-xs text-muted">
            Waiting for the next innings to begin...
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-2.5 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Personal history summary */}
      {user && history.length > 0 && (
        <div className="rounded-2xl border border-line bg-card p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted">Your Picks</h4>
            <span className="text-[11px] font-semibold text-emerald-400 tabular-nums">
              {accuracy}% accuracy ({correct}/{settled.length})
            </span>
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {history.slice(0, 12).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-surface/60 px-2.5 py-1.5 text-xs tabular-nums"
              >
                <span className="text-ink">
                  Inn {p.innings} · Ov {p.over}{' '}
                  <span className="text-muted">({p.bucket})</span>
                </span>
                {p.status === 'SETTLED' ? (
                  <span
                    className={`font-bold ${
                      p.points === 10
                        ? 'text-emerald-400'
                        : p.points === 3
                          ? 'text-sky-300'
                          : 'text-muted'
                    }`}
                  >
                    +{p.points} pts{p.actualRuns !== undefined && p.actualRuns !== null ? ` (${p.actualRuns})` : ''}
                  </span>
                ) : (
                  <span className="text-[10px] uppercase tracking-wider text-amber-300">
                    {p.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
