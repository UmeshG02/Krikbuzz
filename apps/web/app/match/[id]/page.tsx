'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Bot,
  ClipboardList,
  MessageSquare,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { ScoreboardHeader } from '@/features/match-centre/ScoreboardHeader';
import { BallFeed } from '@/features/match-centre/BallFeed';
import { ScorecardPanel } from '@/features/match-centre/ScorecardPanel';
import { AnalyticsPanel } from '@/features/match-centre/AnalyticsPanel';
import { PredictionsPanel } from '@/features/match-centre/PredictionsPanel';
import { LeaderboardPanel } from '@/features/match-centre/LeaderboardPanel';
import { FanChatPanel } from '@/features/match-centre/FanChatPanel';
import { AskAiPanel } from '@/features/match-centre/AskAiPanel';

type CentreTab =
  | 'live'
  | 'scorecard'
  | 'commentary'
  | 'analytics'
  | 'predictions'
  | 'leaderboard'
  | 'chat'
  | 'ask';

const TABS: Array<{ id: CentreTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'live', label: 'Live', icon: Activity },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'commentary', label: 'Commentary', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'predictions', label: 'Predictions', icon: Target },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Bot },
];

export default function MatchCentrePage() {
  const params = useParams<{ id: string }>();
  const matchId = params?.id || 'demo';
  const [activeTab, setActiveTab] = useState<CentreTab>('live');
  const [rightTab, setRightTab] = useState<'predictions' | 'leaderboard' | 'chat'>('predictions');

  const {
    connectionState,
    scoreboard,
    balls,
    scorecards,
    summaries,
    leaderboard,
    chatMessages,
    setChatMessages,
    lastUpdated,
    lastSeq,
    isLoading,
    error,
    flashEvent,
  } = useMatchSocket(matchId);

  const isOffline = connectionState === 'offline';

  return (
    <div className="min-h-screen flex flex-col bg-canvas pb-16 xl:pb-6">
      <Navbar />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 sm:px-6">
        {isLoading && !scoreboard ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-44 rounded-2xl border border-line bg-card" />
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div className="hidden xl:block xl:col-span-3 h-96 rounded-2xl bg-card border border-line" />
              <div className="xl:col-span-6 h-96 rounded-2xl bg-card border border-line" />
              <div className="hidden xl:block xl:col-span-3 h-96 rounded-2xl bg-card border border-line" />
            </div>
          </div>
        ) : error && !scoreboard ? (
          <div className="mx-auto max-w-md rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
            <h1 className="text-base font-bold text-rose-300">Unable to load match</h1>
            <p className="mt-1 text-xs text-rose-200/80">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950"
            >
              Retry
            </button>
          </div>
        ) : scoreboard ? (
          <>
            {/* Top Mobile/Tablet scrollable tabs */}
            <div className="mb-3 flex gap-1.5 overflow-x-auto no-scrollbar xl:hidden pb-1">
              {TABS.map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                      active
                        ? 'bg-emerald-500 text-slate-950'
                        : 'border border-line bg-card text-muted hover:text-ink'
                    }`}
                  >
                    <t.icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Desktop 3-Column Control Centre */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
              {/* Left Column (Desktop): Scorecard & Summaries */}
              <aside className="hidden xl:block xl:col-span-3 space-y-4 sticky top-[72px] max-h-[calc(100vh-88px)] overflow-y-auto pr-1">
                <ScorecardPanel scorecards={scorecards} summaries={summaries} />
              </aside>

              {/* Centre Column: Live Scoreboard + Main Tabbed Content */}
              <section className="xl:col-span-6 space-y-4 min-w-0">
                <ScoreboardHeader
                  scoreboard={scoreboard}
                  connectionState={connectionState}
                  lastUpdated={lastUpdated}
                  lastSeq={lastSeq}
                  flashEvent={flashEvent}
                />

                {/* Desktop centre tab strip */}
                <div className="hidden xl:flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
                  {(
                    [
                      { id: 'live', label: 'Live Feed', icon: Activity },
                      { id: 'commentary', label: 'Commentary', icon: Sparkles },
                      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
                      { id: 'ask', label: 'Ask AI', icon: Bot },
                    ] as const
                  ).map((t) => {
                    const active =
                      activeTab === t.id ||
                      (t.id === 'live' && ['scorecard', 'predictions', 'leaderboard', 'chat'].includes(activeTab));
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-card text-emerald-400 shadow-sm'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        <t.icon className="h-3.5 w-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {/* Main active panel */}
                <div>
                  {(activeTab === 'live' || activeTab === 'commentary') && (
                    <BallFeed balls={balls} showCommentarySource />
                  )}
                  {activeTab === 'analytics' && (
                    <AnalyticsPanel scorecards={scorecards} balls={balls} />
                  )}
                  {activeTab === 'ask' && <AskAiPanel matchId={matchId} isOffline={isOffline} />}

                  {/* Mobile/Tablet exclusive tab views */}
                  <div className="xl:hidden">
                    {activeTab === 'scorecard' && (
                      <ScorecardPanel scorecards={scorecards} summaries={summaries} />
                    )}
                    {activeTab === 'predictions' && (
                      <PredictionsPanel
                        matchId={matchId}
                        scoreboard={scoreboard}
                        isOffline={isOffline}
                      />
                    )}
                    {activeTab === 'leaderboard' && <LeaderboardPanel entries={leaderboard} />}
                    {activeTab === 'chat' && (
                      <FanChatPanel
                        matchId={matchId}
                        messages={chatMessages}
                        setMessages={setChatMessages}
                        isOffline={isOffline}
                      />
                    )}
                  </div>
                </div>
              </section>

              {/* Right Column (Desktop): Predictions, Leaderboard, Fan Chat */}
              <aside className="hidden xl:block xl:col-span-3 space-y-3 sticky top-[72px]">
                <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
                  {(
                    [
                      { id: 'predictions', label: 'Predict', icon: Target },
                      { id: 'leaderboard', label: 'Board', icon: Trophy },
                      { id: 'chat', label: 'Chat', icon: MessageSquare },
                    ] as const
                  ).map((rt) => (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => setRightTab(rt.id)}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                        rightTab === rt.id
                          ? 'bg-card text-emerald-400 shadow-sm'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      <rt.icon className="h-3.5 w-3.5" />
                      {rt.label}
                    </button>
                  ))}
                </div>

                {rightTab === 'predictions' && (
                  <>
                    <PredictionsPanel
                      matchId={matchId}
                      scoreboard={scoreboard}
                      isOffline={isOffline}
                    />
                    <LeaderboardPanel entries={leaderboard} />
                  </>
                )}
                {rightTab === 'leaderboard' && <LeaderboardPanel entries={leaderboard} />}
                {rightTab === 'chat' && (
                  <FanChatPanel
                    matchId={matchId}
                    messages={chatMessages}
                    setMessages={setChatMessages}
                    isOffline={isOffline}
                  />
                )}
              </aside>
            </div>
          </>
        ) : null}
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Mobile match navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface/95 backdrop-blur-md xl:hidden"
      >
        {(
          [
            { id: 'live', label: 'Live', icon: Activity },
            { id: 'predictions', label: 'Predict', icon: Target },
            { id: 'leaderboard', label: 'Board', icon: Trophy },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'ask', label: 'Ask AI', icon: Bot },
          ] as const
        ).map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold min-h-[54px] transition-colors ${
                active ? 'text-emerald-400' : 'text-muted'
              }`}
            >
              <item.icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
