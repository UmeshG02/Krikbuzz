'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Radio, AlertTriangle } from 'lucide-react';
import type { ScoreboardSnapshot } from '@krikbuzz/shared-types';
import type { ConnectionState } from '@/hooks/useMatchSocket';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { PushToggle } from '@/components/PushToggle';
import { getBallChipClasses, formatTimeAgo } from '@/lib/utils';

interface ScoreboardHeaderProps {
  scoreboard: ScoreboardSnapshot;
  connectionState: ConnectionState;
  lastUpdated: string | null;
  lastSeq: number;
  flashEvent: { id: number; type: 'four' | 'six' | 'wicket' | 'result'; text: string } | null;
}

export function ScoreboardHeader({
  scoreboard,
  connectionState,
  lastUpdated,
  lastSeq,
  flashEvent,
}: ScoreboardHeaderProps) {
  const isOffline = connectionState === 'offline';

  return (
    <section
      aria-label="Live scoreboard"
      className="relative overflow-hidden rounded-2xl border border-line bg-card p-4 sm:p-5 shadow-lg shadow-black/20"
    >
      {/* Subtle accent top strip */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1 opacity-90"
        style={{
          background: `linear-gradient(90deg, ${scoreboard.battingColor}, #10B981, ${scoreboard.bowlingColor})`,
        }}
      />

      {/* Top metadata row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ConnectionBadge state={connectionState} />
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
            <Radio className="h-3 w-3" />
            Simulated Live Match
          </span>
          <span className="text-[11px] text-muted tabular-nums">
            Inn {scoreboard.displayInnings} · Cycle #{scoreboard.matchCycle} · Seq #{lastSeq}
          </span>
        </div>
        <PushToggle />
      </div>

      {/* Offline warning banner */}
      {isOffline && (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            You are offline — showing the last verified cached scorecard
            {lastUpdated ? ` (updated ${formatTimeAgo(lastUpdated)})` : ''}. Score is not live.
          </span>
        </div>
      )}

      {/* Main score row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-extrabold text-slate-950"
              style={{ backgroundColor: scoreboard.battingColor }}
            >
              {scoreboard.battingShort}
            </span>
            <h1 className="truncate font-display text-xl sm:text-2xl font-bold tracking-wide text-ink">
              {scoreboard.battingTeam}
            </h1>
            <span className="text-xs text-muted">vs {scoreboard.bowlingShort}</span>
          </div>

          <div className="mt-1 flex items-baseline gap-3">
            <motion.span
              key={`${scoreboard.runs}-${scoreboard.wickets}`}
              initial={{ y: -6, opacity: 0.7 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.22 }}
              className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight text-ink tabular-nums"
            >
              {scoreboard.runs}/{scoreboard.wickets}
            </motion.span>
            <span className="font-display text-2xl sm:text-3xl font-semibold text-muted tabular-nums">
              ({scoreboard.overs})
            </span>
          </div>
        </div>

        {/* Rate / Target strip */}
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <div className="rounded-xl border border-line bg-surface/80 px-3 py-1.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">CRR</div>
            <div className="font-display text-lg font-bold text-emerald-400 tabular-nums">
              {scoreboard.runRate.toFixed(2)}
            </div>
          </div>

          {scoreboard.target !== null && (
            <>
              <div className="rounded-xl border border-line bg-surface/80 px-3 py-1.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Target
                </div>
                <div className="font-display text-lg font-bold text-ink tabular-nums">
                  {scoreboard.target}
                </div>
              </div>
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                  RRR
                </div>
                <div className="font-display text-lg font-bold text-sky-300 tabular-nums">
                  {(scoreboard.requiredRunRate ?? 0).toFixed(2)}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Chase sentence or match result */}
      {scoreboard.target !== null && scoreboard.runsNeeded !== null && (
        <p className="mt-2.5 text-xs sm:text-sm font-medium text-sky-300 tabular-nums">
          {scoreboard.battingShort} need <span className="font-bold">{scoreboard.runsNeeded}</span>{' '}
          run{scoreboard.runsNeeded === 1 ? '' : 's'} from{' '}
          <span className="font-bold">{scoreboard.remainingBalls}</span> ball
          {scoreboard.remainingBalls === 1 ? '' : 's'}
        </p>
      )}

      {/* Celebratory / wicket banner */}
      <AnimatePresence mode="wait">
        {flashEvent && (
          <motion.div
            key={flashEvent.id}
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.22 }}
            role="status"
            aria-live="assertive"
            className={`mt-3 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold tracking-wide ${
              flashEvent.type === 'wicket'
                ? 'border border-rose-500/50 bg-rose-500/20 text-rose-200'
                : flashEvent.type === 'six'
                  ? 'border border-violet-500/50 bg-violet-500/20 text-violet-200'
                  : flashEvent.type === 'four'
                    ? 'border border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
            }`}
          >
            {flashEvent.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active crease batters + bowler */}
      <div className="mt-4 grid grid-cols-1 gap-2 border-t border-line pt-3 sm:grid-cols-3 text-xs">
        {scoreboard.striker && (
          <div className="flex items-center justify-between rounded-xl bg-surface/70 px-3 py-2">
            <span className="truncate font-semibold text-ink">
              {scoreboard.striker.name} <span className="text-emerald-400">*</span>
            </span>
            <span className="shrink-0 pl-2 font-bold text-ink tabular-nums">
              {scoreboard.striker.runs}
              <span className="font-normal text-muted"> ({scoreboard.striker.balls})</span>
            </span>
          </div>
        )}
        {scoreboard.nonStriker && (
          <div className="flex items-center justify-between rounded-xl bg-surface/70 px-3 py-2">
            <span className="truncate font-medium text-muted">{scoreboard.nonStriker.name}</span>
            <span className="shrink-0 pl-2 font-semibold text-ink tabular-nums">
              {scoreboard.nonStriker.runs}
              <span className="font-normal text-muted"> ({scoreboard.nonStriker.balls})</span>
            </span>
          </div>
        )}
        {scoreboard.bowler && (
          <div className="flex items-center justify-between rounded-xl bg-surface/70 px-3 py-2">
            <span className="truncate font-medium text-sky-300">{scoreboard.bowler.name}</span>
            <span className="shrink-0 pl-2 font-semibold text-ink tabular-nums">
              {scoreboard.bowler.wickets}/{scoreboard.bowler.runs}
              <span className="font-normal text-muted"> ({scoreboard.bowler.overs})</span>
            </span>
          </div>
        )}
      </div>

      {/* Recent deliveries strip */}
      <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-muted">
          Recent
        </span>
        {scoreboard.recentBalls.length === 0 ? (
          <span className="text-xs text-muted">Waiting for first delivery...</span>
        ) : (
          scoreboard.recentBalls.slice(-12).map((lbl, idx) => (
            <span
              key={`${idx}-${lbl}`}
              className={`inline-flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums ${getBallChipClasses(lbl)}`}
            >
              {lbl}
            </span>
          ))
        )}
      </div>
    </section>
  );
}
