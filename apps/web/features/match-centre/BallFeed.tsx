'use client';

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, FileText, Filter } from 'lucide-react';
import type { BallEvent } from '@krikbuzz/shared-types';
import { getBallChipClasses } from '@/lib/utils';

type FeedFilter = 'all' | 'wickets' | 'boundaries' | 'extras' | 'ai';

export function BallFeed({
  balls,
  showCommentarySource = true,
}: {
  balls: BallEvent[];
  showCommentarySource?: boolean;
}) {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const counts = useMemo(() => {
    let wickets = 0;
    let boundaries = 0;
    let extras = 0;
    let ai = 0;
    for (const b of balls) {
      if (b.isWicket) wickets += 1;
      if (b.batRuns === 4 || b.batRuns === 6) boundaries += 1;
      if (!b.isLegal || b.extras > 0) extras += 1;
      if (b.commentary?.source === 'ai') ai += 1;
    }
    return { all: balls.length, wickets, boundaries, extras, ai };
  }, [balls]);

  const overSummaries = useMemo(() => {
    const map = new Map<string, { innings: number; over: number; runs: number; wickets: number; labels: string[] }>();
    for (const b of balls) {
      const key = `${b.innings}-${b.over}`;
      const existing = map.get(key);
      if (existing) {
        existing.runs += b.runs;
        if (b.isWicket) existing.wickets += 1;
        existing.labels.push(b.label);
      } else {
        map.set(key, {
          innings: b.innings,
          over: b.over,
          runs: b.runs,
          wickets: b.isWicket ? 1 : 0,
          labels: [b.label],
        });
      }
    }
    return map;
  }, [balls]);

  const filtered = useMemo(() => {
    const rev = [...balls].reverse();
    if (filter === 'wickets') return rev.filter((b) => b.isWicket);
    if (filter === 'boundaries') return rev.filter((b) => b.batRuns === 4 || b.batRuns === 6);
    if (filter === 'extras') return rev.filter((b) => !b.isLegal || b.extras > 0);
    if (filter === 'ai') return rev.filter((b) => b.commentary?.source === 'ai');
    return rev;
  }, [balls, filter]);

  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-card/50 p-8 text-center">
        <p className="text-sm font-medium text-ink">No deliveries yet</p>
        <p className="mt-1 text-xs text-muted">
          The live simulator will begin delivering balls automatically in a moment.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Filter chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <span className="inline-flex items-center gap-1 pr-1 text-[10px] font-semibold uppercase tracking-wider text-muted shrink-0">
          <Filter className="h-3 w-3" />
          Filter
        </span>
        {(
          [
            { id: 'all', label: 'All', count: counts.all },
            { id: 'wickets', label: 'Wickets', count: counts.wickets },
            { id: 'boundaries', label: '4s & 6s', count: counts.boundaries },
            { id: 'extras', label: 'Extras', count: counts.extras },
            { id: 'ai', label: 'AI Only', count: counts.ai },
          ] as const
        ).map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400'
                  : 'border-line bg-card text-muted hover:text-ink'
              }`}
            >
              <span>{chip.label}</span>
              <span className="tabular-nums opacity-75">{chip.count}</span>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-card/40 p-6 text-center text-xs text-muted">
          No deliveries match the selected filter yet.
        </div>
      ) : (
        <div className="space-y-2.5" role="feed" aria-label="Ball by ball feed">
          <AnimatePresence initial={false}>
            {filtered.slice(0, 70).map((ball, idx) => {
              const isAi = ball.commentary?.source === 'ai';
              const text = ball.commentary?.text || ball.description;
              const prevBall = filtered[idx - 1];
              const showOverHeader =
                filter === 'all' &&
                prevBall &&
                (prevBall.over !== ball.over || prevBall.innings !== ball.innings);
              const overStat = overSummaries.get(`${ball.innings}-${ball.over}`);

              return (
                <div key={`${ball.matchId}-${ball.seq}`} className="space-y-2">
                  {/* Inline Over Summary Card between overs */}
                  {showOverHeader && overStat && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-bold text-sky-300 tabular-nums">
                          END OF OVER {overStat.over}
                        </span>
                        <span className="text-ink font-semibold tabular-nums">
                          {overStat.runs} run{overStat.runs === 1 ? '' : 's'} · {overStat.wickets} wkt{overStat.wickets === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                        {overStat.labels.map((lbl, i) => (
                          <span
                            key={i}
                            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] tabular-nums ${getBallChipClasses(lbl)}`}
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <motion.article
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`rounded-xl border p-3 transition-colors ${
                      ball.isWicket
                        ? 'border-rose-500/40 bg-rose-500/5'
                        : ball.batRuns === 6
                          ? 'border-violet-500/40 bg-violet-500/5'
                          : ball.batRuns === 4
                            ? 'border-amber-500/35 bg-amber-500/5'
                            : 'border-line bg-card'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-xs tabular-nums ${getBallChipClasses(ball.label)}`}
                        >
                          {ball.label}
                        </span>
                        <span className="text-[10px] font-medium text-muted tabular-nums">
                          {ball.over}.{ball.ballInOver}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-ink">
                            {ball.bowler} <span className="text-muted font-normal">to</span> {ball.batter}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {showCommentarySource && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                  isAi
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-surface text-muted border border-line'
                                }`}
                                title={
                                  isAi
                                    ? `AI commentary generated via ${ball.commentary?.provider || 'LLM'}`
                                    : 'Deterministic factual fallback commentary'
                                }
                              >
                                {isAi ? (
                                  <>
                                    <Sparkles className="h-2.5 w-2.5" />
                                    AI
                                  </>
                                ) : (
                                  <>
                                    <FileText className="h-2.5 w-2.5" />
                                    Factual
                                  </>
                                )}
                              </span>
                            )}
                            <span className="text-[10px] text-muted tabular-nums">#{ball.seq}</span>
                          </div>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm leading-relaxed text-ink/90">{text}</p>
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted tabular-nums">
                          <span>
                            {ball.scoreboard.battingShort} {ball.scoreboard.runs}/{ball.scoreboard.wickets}
                          </span>
                          <span>Ov {ball.scoreboard.overs}</span>
                          {!ball.isLegal && <span className="text-sky-400 font-medium">Extra ball</span>}
                        </div>
                      </div>
                    </div>
                  </motion.article>
                </div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
