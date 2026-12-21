'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Flame, TrendingUp } from 'lucide-react';
import type { BallEvent, InningsScorecard } from '@krikbuzz/shared-types';

const TOOLTIP_STYLE = {
  backgroundColor: '#0F172A',
  borderColor: '#1E2D44',
  borderRadius: '10px',
  fontSize: '12px',
  color: '#F8FAFC',
};

export function AnalyticsPanel({
  scorecards,
  balls,
}: {
  scorecards: InningsScorecard[];
  balls: BallEvent[];
}) {
  const firstCard = scorecards.find((s) => s.displayInnings === 1);
  const secondCard = scorecards.find((s) => s.displayInnings === 2);
  const currentCard = scorecards[scorecards.length - 1];
  const overData = currentCard?.overSummaries || [];

  // Build dual-innings cumulative worm + CRR trend
  const maxOvers = Math.max(
    firstCard?.overSummaries.length ?? 0,
    secondCard?.overSummaries.length ?? 0,
  );
  let cum1 = 0;
  let cum2 = 0;
  const wormData = Array.from({ length: maxOvers }, (_, idx) => {
    const overNum = idx + 1;
    const o1 = firstCard?.overSummaries.find((o) => o.over === overNum);
    const o2 = secondCard?.overSummaries.find((o) => o.over === overNum);
    if (o1) cum1 += o1.runs;
    if (o2) cum2 += o2.runs;
    return {
      over: `O${overNum}`,
      inn1: o1 ? cum1 : null,
      inn2: o2 ? cum2 : null,
      crr: (secondCard && o2) ? Number((cum2 / overNum).toFixed(2)) : o1 ? Number((cum1 / overNum).toFixed(2)) : null,
    };
  });

  // Manhattan runs-per-over data for active innings
  const manhattanData = overData.map((o) => ({
    over: `O${o.over}`,
    runs: o.runs,
    wickets: o.wickets,
  }));

  // Compute real leaders from persisted scorecard state
  const topBatter = currentCard
    ? [...currentCard.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
    : null;
  const topBowler = currentCard
    ? [...currentCard.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
    : null;
  const last12Runs = balls.slice(-12).reduce((s, b) => s + b.runs, 0);
  const last12Wkts = balls.slice(-12).filter((b) => b.isWicket).length;

  const fours = currentCard?.batters.reduce((s, b) => s + b.fours, 0) ?? 0;
  const sixes = currentCard?.batters.reduce((s, b) => s + b.sixes, 0) ?? 0;
  const dots = balls.filter((b) => b.isLegal && b.runs === 0 && !b.isWicket).length;
  const others = Math.max(0, (currentCard?.runs ?? 0) - fours * 4 - sixes * 6);

  const runDist = [
    { name: 'Fours (4s)', value: fours * 4, color: '#F59E0B' },
    { name: 'Sixes (6s)', value: sixes * 6, color: '#8B5CF6' },
    { name: 'Running / Extras', value: others, color: '#10B981' },
  ].filter((d) => d.value > 0);

  if (overData.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-card/50 p-8 text-center">
        <p className="text-sm font-medium text-ink">Analytics warming up</p>
        <p className="mt-1 text-xs text-muted">
          Over-by-over run charts, chase worm, and momentum metrics appear after Over 1 completes.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Live Performers & Momentum Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
            <Award className="h-3.5 w-3.5" />
            Top Batter
          </div>
          <div className="mt-1 truncate text-sm font-bold text-ink">{topBatter?.name || '—'}</div>
          <div className="text-xs text-muted tabular-nums">
            {topBatter ? `${topBatter.runs} (${topBatter.balls}) · SR ${topBatter.strikeRate.toFixed(1)}` : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-400">
            <TrendingUp className="h-3.5 w-3.5" />
            Top Bowler
          </div>
          <div className="mt-1 truncate text-sm font-bold text-ink">{topBowler?.name || '—'}</div>
          <div className="text-xs text-muted tabular-nums">
            {topBowler ? `${topBowler.wickets}/${topBowler.runs} (${topBowler.overs}) · Econ ${topBowler.economy.toFixed(1)}` : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
            <Flame className="h-3.5 w-3.5" />
            Last 12 Balls
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-ink tabular-nums">
            {last12Runs}/{last12Wkts}
          </div>
          <div className="text-[11px] text-muted tabular-nums">
            {last12Wkts >= 2 ? 'Bowling momentum' : last12Runs >= 18 ? 'Batting surge' : 'Balanced phase'}
          </div>
        </div>
      </div>

      {/* Runs Per Over (Manhattan — wicket overs highlighted rose) */}
      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">Runs Per Over (Manhattan)</h3>
          <span className="text-[11px] text-muted">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 mr-1" />Clean over
            <span className="inline-block h-2 w-2 rounded-full bg-rose-500 ml-3 mr-1" />Wicket over
          </span>
        </div>
        <div className="h-56 w-full" role="img" aria-label="Bar chart of runs scored per over">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={manhattanData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
              <XAxis dataKey="over" stroke="#94A3B8" fontSize={11} />
              <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="runs" radius={[6, 6, 0, 0]} name="Runs">
                {manhattanData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.wickets > 0 ? '#F43F5E' : '#10B981'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Dual-Innings Chase Worm Comparison */}
      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">
            {secondCard ? 'Chase Worm Comparison' : 'Cumulative Run Progression'}
          </h3>
          {currentCard?.target && (
            <span className="text-[11px] font-semibold text-sky-300 tabular-nums">
              Target: {currentCard.target}
            </span>
          )}
        </div>
        <div className="h-56 w-full" role="img" aria-label="Cumulative run progression comparison chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={wormData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
              <XAxis dataKey="over" stroke="#94A3B8" fontSize={11} />
              <YAxis stroke="#94A3B8" fontSize={11} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {firstCard && (
                <Line
                  type="monotone"
                  dataKey="inn1"
                  stroke="#38BDF8"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#38BDF8' }}
                  connectNulls
                  name={`${firstCard.battingTeam.shortName} (1st Inn)`}
                />
              )}
              {secondCard && (
                <Line
                  type="monotone"
                  dataKey="inn2"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#10B981' }}
                  connectNulls
                  name={`${secondCard.battingTeam.shortName} (Chase)`}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Run Rate Trend + Boundary Share */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-card p-4">
          <h3 className="mb-3 text-sm font-bold text-ink">Run Rate Trend (CRR)</h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={wormData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="over" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                {secondCard?.target && (
                  <ReferenceLine
                    y={Number((secondCard.target / 20).toFixed(2))}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                    label={{ value: 'Par RR', fill: '#F59E0B', fontSize: 10 }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="crr"
                  stroke="#8B5CF6"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#8B5CF6' }}
                  name="CRR"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-card p-4">
          <h3 className="mb-2 text-sm font-bold text-ink">Boundary & Scoring Share</h3>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={runDist}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={40}
                  outerRadius={64}
                  paddingAngle={3}
                >
                  {runDist.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-3 text-[11px] text-muted tabular-nums">
            <span className="text-amber-300 font-medium">4s: {fours}</span>
            <span className="text-violet-300 font-medium">6s: {sixes}</span>
            <span className="text-slate-300">Dot balls (feed): {dots}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
