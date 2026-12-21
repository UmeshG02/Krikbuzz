'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { InningsScorecard, InningsSummaryDto } from '@krikbuzz/shared-types';

export function ScorecardPanel({
  scorecards,
  summaries,
}: {
  scorecards: InningsScorecard[];
  summaries: InningsSummaryDto[];
}) {
  const [selectedIdx, setSelectedIdx] = useState(Math.max(0, scorecards.length - 1));
  const safeIdx = Math.min(selectedIdx, Math.max(0, scorecards.length - 1));
  const card = scorecards[safeIdx];

  if (!card) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-card/50 p-6 text-center text-xs text-muted">
        Scorecard will populate once deliveries begin.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Innings selector */}
      {scorecards.length > 1 && (
        <div className="flex gap-1.5 rounded-xl bg-surface p-1 border border-line">
          {scorecards.map((sc, i) => (
            <button
              key={sc.inningsId}
              type="button"
              onClick={() => setSelectedIdx(i)}
              className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                i === safeIdx ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {sc.battingTeam.shortName} {sc.runs}/{sc.wickets} ({sc.overs})
            </button>
          ))}
        </div>
      )}

      {/* AI 3-Highlight Innings Summary (G2) */}
      {summaries
        .filter((s) => s.innings === card.inningsId)
        .map((summary) => (
          <div
            key={summary.id}
            className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <Sparkles className="h-3.5 w-3.5" />
                Innings {summary.displayInnings} Summary
              </span>
              <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-muted">
                {summary.source === 'ai' ? 'AI Generated' : 'Verified Facts'}
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-ink/90">
              {summary.highlights.map((h, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-bold text-emerald-400">{i + 1}.</span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}

      {/* Batting Table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="flex items-center justify-between border-b border-line bg-surface/60 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
            {card.battingTeam.name} Batting
          </h3>
          <span className="text-xs font-bold text-emerald-400 tabular-nums">
            {card.runs}/{card.wickets} ({card.overs})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase text-muted">
                <th className="px-3 py-2 font-semibold">Batter</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">B</th>
                <th className="px-2 py-2 text-right font-semibold">4s</th>
                <th className="px-2 py-2 text-right font-semibold">6s</th>
                <th className="px-3 py-2 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60 tabular-nums">
              {card.batters.map((b) => (
                <tr key={b.id} className="hover:bg-surface/40">
                  <td className="px-3 py-2">
                    <div className="font-medium text-ink">
                      {b.name} {!b.isOut && <span className="text-emerald-400">*</span>}
                    </div>
                    {b.dismissalText && (
                      <div className="text-[10px] text-muted">{b.dismissalText}</div>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right font-bold text-ink">{b.runs}</td>
                  <td className="px-2 py-2 text-right text-muted">{b.balls}</td>
                  <td className="px-2 py-2 text-right text-muted">{b.fours}</td>
                  <td className="px-2 py-2 text-right text-muted">{b.sixes}</td>
                  <td className="px-3 py-2 text-right text-muted">{b.strikeRate.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-line bg-surface/40 px-3.5 py-2 text-[11px] text-muted tabular-nums">
          <span>Extras</span>
          <span className="font-semibold text-ink">{card.extras}</span>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="overflow-hidden rounded-2xl border border-line bg-card">
        <div className="border-b border-line bg-surface/60 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
            {card.bowlingTeam.name} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase text-muted">
                <th className="px-3 py-2 font-semibold">Bowler</th>
                <th className="px-2 py-2 text-right font-semibold">O</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">W</th>
                <th className="px-3 py-2 text-right font-semibold">ECON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60 tabular-nums">
              {card.bowlers.map((bw) => (
                <tr key={bw.id} className="hover:bg-surface/40">
                  <td className="px-3 py-2 font-medium text-ink">{bw.name}</td>
                  <td className="px-2 py-2 text-right text-muted">{bw.overs}</td>
                  <td className="px-2 py-2 text-right text-muted">{bw.runs}</td>
                  <td className="px-2 py-2 text-right font-bold text-rose-400">{bw.wickets}</td>
                  <td className="px-3 py-2 text-right text-muted">{bw.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {card.fallOfWickets.length > 0 && (
        <div className="rounded-2xl border border-line bg-card p-3.5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {card.fallOfWickets.map((fow) => (
              <span
                key={fow.wicketNumber}
                className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200 tabular-nums"
              >
                {fow.score}/{fow.wicketNumber} ({fow.batterName}, {fow.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
