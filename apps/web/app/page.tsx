'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Bot,
  MessageSquare,
  Radio,
  ShieldCheck,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import type { MatchSummary } from '@krikbuzz/shared-types';
import { Navbar } from '@/components/Navbar';
import { apiFetch } from '@/lib/api';
import { getBallChipClasses } from '@/lib/utils';

export default function HomePage() {
  const { data } = useQuery({
    queryKey: ['matches'],
    queryFn: () => apiFetch<{ matches: MatchSummary[] }>('/api/matches'),
    refetchInterval: 4000,
  });

  const demoMatch = data?.matches.find((m) => m.id === 'demo') || data?.matches[0];
  const sb = demoMatch?.scoreboard;

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-line">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(56,189,248,0.10),transparent_55%)]" />
          <div className="relative mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="lg:col-span-7"
              >
                <span className="inline-flex items-center gap-2 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-400">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  Always-Live T20 Match Centre
                </span>

                <h1 className="mt-5 font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold leading-[0.95] tracking-tight text-ink">
                  Every Ball.
                  <br />
                  Every Moment.
                  <br />
                  <span className="text-emerald-400">Live.</span>
                </h1>

                <p className="mt-5 max-w-xl text-sm sm:text-base leading-relaxed text-muted">
                  Real-time ball-by-ball updates streamed over native WebSockets with seamless
                  reconnect replay, over run predictions, AI-moderated fan chat, and grounded match
                  intelligence backed by PostgreSQL.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href="/match/demo"
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                  >
                    Enter Match Centre
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex h-11 items-center rounded-xl border border-line bg-card px-5 text-sm font-semibold text-ink transition-colors hover:border-emerald-500/50"
                  >
                    Create Fan Account
                  </Link>
                </div>
              </motion.div>

              {/* Live Featured Match Card */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.08 }}
                className="lg:col-span-5"
              >
                <Link
                  href="/match/demo"
                  className="group block overflow-hidden rounded-2xl border border-line bg-card p-5 shadow-xl shadow-black/25 transition-all hover:border-emerald-500/60"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-ping" />
                      Live · Demo
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-sky-300">
                      <Radio className="h-3 w-3" />
                      Simulated Live Match
                    </span>
                  </div>

                  <p className="text-xs font-medium text-muted">
                    {demoMatch?.name || 'Mumbai Strikers vs Bengaluru Blasters'}
                  </p>

                  {sb ? (
                    <div className="mt-4 space-y-4">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-extrabold text-slate-950"
                              style={{ backgroundColor: sb.battingColor }}
                            >
                              {sb.battingShort}
                            </span>
                            <span className="font-display text-xl font-bold text-ink">
                              {sb.battingTeam}
                            </span>
                          </div>
                          <div className="mt-1 flex items-baseline gap-2.5">
                            <span className="font-display text-5xl font-extrabold text-ink tabular-nums">
                              {sb.runs}/{sb.wickets}
                            </span>
                            <span className="font-display text-2xl font-semibold text-muted tabular-nums">
                              ({sb.overs})
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] uppercase tracking-wider text-muted">CRR</div>
                          <div className="font-display text-2xl font-bold text-emerald-400 tabular-nums">
                            {sb.runRate.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs border-t border-line pt-3">
                        <span className="text-muted">
                          vs <strong className="text-ink">{sb.bowlingTeam}</strong>
                        </span>
                        <span className="text-muted tabular-nums">Seq #{demoMatch?.latestSeq}</span>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {sb.recentBalls.slice(-8).map((lbl, idx) => (
                          <span
                            key={`${idx}-${lbl}`}
                            className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums ${getBallChipClasses(lbl)}`}
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3 animate-pulse">
                      <div className="h-10 w-36 rounded-lg bg-surface" />
                      <div className="h-4 w-52 rounded bg-surface" />
                      <div className="flex gap-2 pt-2">
                        {Array.from({ length: 6 }).map((_, i) => (
                          <div key={i} className="h-7 w-7 rounded-full bg-surface" />
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-5 flex items-center justify-between text-xs font-semibold text-emerald-400">
                    <span>Open live scoreboard & commentary</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Feature Overview Grid */}
        <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
                Built for Real-Time Cricket Scale
              </h2>
              <p className="mt-1 text-sm text-muted">
                Every core feature runs against persistent PostgreSQL state, native WebSockets, and Redis.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Zap,
                title: 'Zero-Drop Live Feed',
                desc: 'Native ws stream with race-safe reconnect replay so fans never miss a ball after network drops.',
                accent: 'text-emerald-400',
              },
              {
                icon: Target,
                title: 'Over Predictions',
                desc: 'Pick 0–5, 6–10, or 11+ runs before each over starts. Transactional locking & idempotent scoring.',
                accent: 'text-sky-400',
              },
              {
                icon: Trophy,
                title: 'Live Leaderboard',
                desc: 'Deterministic server-calculated rankings broadcast immediately when overs complete.',
                accent: 'text-amber-400',
              },
              {
                icon: MessageSquare,
                title: 'AI-Moderated Chat',
                desc: 'Atomic Redis sliding-window rate limiting (5/10s) and fail-closed English/Hindi/Hinglish moderation.',
                accent: 'text-violet-400',
              },
              {
                icon: Bot,
                title: 'Grounded Ask AI',
                desc: 'Approved PostgreSQL stats tools answer match questions with zero hallucinated numbers or stats.',
                accent: 'text-emerald-400',
              },
              {
                icon: Activity,
                title: 'Offline PWA Scorecard',
                desc: 'IndexedDB caches the latest verified scorecard and recent deliveries for instant offline viewing.',
                accent: 'text-rose-400',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-line bg-card p-5 transition-colors hover:border-emerald-500/40"
              >
                <item.icon className={`h-5 w-5 ${item.accent}`} />
                <h3 className="mt-3 text-base font-bold text-ink">{item.title}</h3>
                <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-muted">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface/60">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-muted sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Krikbuzz Live — Original Simulated Match Centre</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/match/demo" className="hover:text-ink">
              Match Centre
            </Link>
            <Link href="/login" className="hover:text-ink">
              Log in
            </Link>
            <Link href="/signup" className="hover:text-ink">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
