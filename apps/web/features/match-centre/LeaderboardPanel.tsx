'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@krikbuzz/shared-types';
import { useAuthStore } from '@/stores/auth-store';

export function LeaderboardPanel({ entries }: { entries: LeaderboardEntry[] }) {
  const user = useAuthStore((s) => s.user);

  const medalClass = (rank: number) => {
    if (rank === 1) return 'bg-amber-400/20 text-amber-300 border-amber-400/50';
    if (rank === 2) return 'bg-slate-300/20 text-slate-200 border-slate-300/40';
    if (rank === 3) return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
    return 'bg-surface text-muted border-line';
  };

  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-bold text-ink">Live Leaderboard</h3>
        </div>
        <span className="text-[11px] text-muted tabular-nums">{entries.length} ranked</span>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface/50 p-6 text-center text-xs text-muted">
          No settled predictions yet. Make a pick for the next over to claim #1!
        </div>
      ) : (
        <div className="space-y-1.5">
          <AnimatePresence>
            {entries.slice(0, 15).map((entry) => {
              const isMe = user?.id === entry.userId;
              return (
                <motion.div
                  key={entry.userId}
                  layout
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                    isMe
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-line bg-surface/50'
                  }`}
                >
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums ${medalClass(entry.rank)}`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-ink">
                      {entry.name} {isMe && <span className="text-[10px] text-emerald-400">(You)</span>}
                    </div>
                    <div className="text-[10px] text-muted tabular-nums">
                      {entry.correctPredictions}/{entry.totalPredictions} correct · {entry.accuracy}% acc
                    </div>
                  </div>
                  <div className="shrink-0 font-display text-lg font-bold text-emerald-400 tabular-nums">
                    {entry.points}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
