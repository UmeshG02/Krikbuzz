'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BallEvent,
  ChatMessageDto,
  InningsScorecard,
  InningsSummaryDto,
  LeaderboardEntry,
  ScoreboardSnapshot,
  WsServerEvent,
} from '@krikbuzz/shared-types';
import { apiFetch, getWsBaseUrl } from '@/lib/api';
import { loadOfflineMatchSnapshot, saveOfflineMatchSnapshot } from '@/lib/offline-cache';

export type ConnectionState = 'connecting' | 'live' | 'catching_up' | 'reconnecting' | 'offline';

interface MatchDetailsResponse {
  match: {
    id: string;
    name: string;
    status: string;
    latestSeq: number;
    currentCycle: number;
    currentInningsId: number;
    scoreboard: ScoreboardSnapshot | null;
    resultText?: string | null;
    winnerShort?: string | null;
  };
  scorecards: InningsScorecard[];
  summaries: InningsSummaryDto[];
}

export function useMatchSocket(matchId: string) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [scoreboard, setScoreboard] = useState<ScoreboardSnapshot | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [scorecards, setScorecards] = useState<InningsScorecard[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryDto[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageDto[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [flashEvent, setFlashEvent] = useState<{
    id: number;
    type: 'four' | 'six' | 'wicket' | 'result';
    text: string;
  } | null>(null);

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const disposedRef = useRef<boolean>(false);
  const gapRecoveringRef = useRef<boolean>(false);
  const flashCounterRef = useRef<number>(0);

  const refreshScorecards = useCallback(async () => {
    try {
      const data = await apiFetch<MatchDetailsResponse>(`/api/matches/${matchId}`);
      setScorecards(data.scorecards);
      setSummaries(data.summaries);
      if (data.match.scoreboard) {
        setScoreboard(data.match.scoreboard);
      }
    } catch {
      // Ignore background scorecard refresh failures while live WS continues
    }
  }, [matchId]);

  const applyIncomingBall = useCallback(
    (ball: BallEvent, silent = false) => {
      if (seenSeqsRef.current.has(ball.seq)) {
        return; // Deduplicate cleanly
      }
      seenSeqsRef.current.add(ball.seq);

      // Update contiguous sequence pointer safely
      if (ball.seq > lastSeqRef.current) {
        lastSeqRef.current = ball.seq;
        setLastSeq(ball.seq);
      }

      setScoreboard(ball.scoreboard);
      setLastUpdated(ball.timestamp);
      setBalls((prev) => {
        const next = [...prev, ball]
          .sort((a, b) => a.seq - b.seq)
          .slice(-150);
        // Persist latest verified snapshot for offline PWA support
        void saveOfflineMatchSnapshot({
          matchId,
          lastSeq: lastSeqRef.current,
          scoreboard: ball.scoreboard,
          recentBalls: next.slice(-60),
          savedAt: ball.timestamp,
        });
        return next;
      });

      if (!silent) {
        if (ball.isWicket) {
          flashCounterRef.current += 1;
          setFlashEvent({
            id: flashCounterRef.current,
            type: 'wicket',
            text: `WICKET! ${ball.dismissedBatter || ball.batter} out (${ball.wicketType})`,
          });
          void refreshScorecards();
        } else if (ball.batRuns === 6) {
          flashCounterRef.current += 1;
          setFlashEvent({
            id: flashCounterRef.current,
            type: 'six',
            text: `MAXIMUM! ${ball.batter} smashes a SIX!`,
          });
        } else if (ball.batRuns === 4) {
          flashCounterRef.current += 1;
          setFlashEvent({
            id: flashCounterRef.current,
            type: 'four',
            text: `FOUR! ${ball.batter} finds the boundary!`,
          });
        }
      }
    },
    [matchId, refreshScorecards],
  );

  const recoverSequenceGap = useCallback(
    async (fromSeq: number) => {
      if (gapRecoveringRef.current) return;
      gapRecoveringRef.current = true;
      setConnectionState('catching_up');
      try {
        const res = await apiFetch<{ balls: BallEvent[] }>(
          `/api/matches/${matchId}/balls?since=${fromSeq}`,
        );
        for (const ball of res.balls) {
          applyIncomingBall(ball, true);
        }
        setConnectionState('live');
      } catch {
        // Retry on next reconnect
      } finally {
        gapRecoveringRef.current = false;
      }
    },
    [matchId, applyIncomingBall],
  );

  const connectSocket = useCallback(() => {
    if (disposedRef.current) return;
    if (typeof window === 'undefined') return;
    if (!navigator.onLine) {
      setConnectionState('offline');
      return;
    }

    const since = lastSeqRef.current;
    const wsUrl = `${getWsBaseUrl()}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
    setConnectionState(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      if (disposedRef.current) {
        socket.close();
        return;
      }
      retryAttemptRef.current = 0;
      setConnectionState(since > 0 ? 'catching_up' : 'live');
    };

    socket.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data as string) as WsServerEvent;

        if (data.type === 'ball') {
          if (lastSeqRef.current > 0 && data.seq > lastSeqRef.current + 1) {
            void recoverSequenceGap(lastSeqRef.current);
            return;
          }
          applyIncomingBall(data);
        } else if (data.type === 'replay_complete') {
          setConnectionState('live');
          void refreshScorecards();
        } else if (data.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === data.seq
                ? {
                    ...b,
                    commentary: {
                      seq: data.seq,
                      text: data.text,
                      fallbackText: b.commentary?.fallbackText || data.text,
                      source: data.source,
                      status: 'READY',
                      provider: data.provider,
                      updatedAt: data.timestamp,
                    },
                  }
                : b,
            ),
          );
        } else if (data.type === 'chat') {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === data.message.id)) return prev;
            return [...prev, data.message].slice(-100);
          });
        } else if (data.type === 'leaderboard') {
          setLeaderboard(data.leaderboard);
        } else if (data.type === 'innings_summary') {
          setSummaries((prev) => {
            const filtered = prev.filter((s) => s.innings !== data.summary.innings);
            return [data.summary, ...filtered];
          });
        } else if (data.type === 'match_result') {
          flashCounterRef.current += 1;
          setFlashEvent({
            id: flashCounterRef.current,
            type: 'result',
            text: data.resultText,
          });
          void refreshScorecards();
        } else if (data.type === 'match_reset') {
          void refreshScorecards();
        }
      } catch {
        // Safely ignore non-JSON or unrecognized frames
      }
    };

    socket.onclose = () => {
      if (disposedRef.current) return;
      if (!navigator.onLine) {
        setConnectionState('offline');
        return;
      }
      setConnectionState('reconnecting');
      const attempt = retryAttemptRef.current;
      retryAttemptRef.current = Math.min(attempt + 1, 6);
      const base = Math.min(15_000, 600 * Math.pow(1.8, attempt));
      const jitter = Math.floor(Math.random() * 400);
      retryTimerRef.current = setTimeout(() => {
        connectSocket();
      }, base + jitter);
    };

    socket.onerror = () => {
      socket.close();
    };
  }, [matchId, applyIncomingBall, recoverSequenceGap, refreshScorecards]);

  useEffect(() => {
    disposedRef.current = false;
    seenSeqsRef.current = new Set();
    lastSeqRef.current = 0;

    async function bootstrap() {
      setIsLoading(true);
      setError(null);

      // Load cached offline snapshot immediately so offline / slow mobile sees something fast
      const cached = await loadOfflineMatchSnapshot(matchId);
      if (cached && !disposedRef.current) {
        setScoreboard(cached.scoreboard);
        setBalls(cached.recentBalls);
        setLastUpdated(cached.savedAt);
        lastSeqRef.current = cached.lastSeq;
        setLastSeq(cached.lastSeq);
        for (const b of cached.recentBalls) {
          seenSeqsRef.current.add(b.seq);
        }
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        setIsLoading(false);
        return;
      }

      try {
        const [details, ballsRes, boardRes, chatRes] = await Promise.all([
          apiFetch<MatchDetailsResponse>(`/api/matches/${matchId}`),
          apiFetch<{ balls: BallEvent[] }>(
            `/api/matches/${matchId}/balls?since=${Math.max(0, (cached?.lastSeq ?? 0))}`,
          ),
          apiFetch<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),
          apiFetch<{ messages: ChatMessageDto[] }>(`/api/matches/${matchId}/chat?limit=50`),
        ]);

        if (disposedRef.current) return;

        setScorecards(details.scorecards);
        setSummaries(details.summaries);
        if (details.match.scoreboard) {
          setScoreboard(details.match.scoreboard);
        }
        setLeaderboard(boardRes.leaderboard);
        setChatMessages(chatRes.messages);

        for (const ball of ballsRes.balls) {
          applyIncomingBall(ball, true);
        }
        if (details.match.latestSeq > lastSeqRef.current) {
          lastSeqRef.current = details.match.latestSeq;
          setLastSeq(details.match.latestSeq);
        }

        setIsLoading(false);
        connectSocket();
      } catch (err) {
        if (disposedRef.current) return;
        setIsLoading(false);
        if (!cached) {
          setError(err instanceof Error ? err.message : 'Unable to load match data');
        }
        setConnectionState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        retryTimerRef.current = setTimeout(() => connectSocket(), 2500);
      }
    }

    void bootstrap();

    const handleOnline = () => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        retryAttemptRef.current = 0;
        connectSocket();
      }
    };
    const handleOffline = () => {
      setConnectionState('offline');
      wsRef.current?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposedRef.current = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      wsRef.current?.close();
    };
  }, [matchId, applyIncomingBall, connectSocket]);

  // Periodically clear celebratory flash banner
  useEffect(() => {
    if (!flashEvent) return;
    const t = setTimeout(() => setFlashEvent(null), 2600);
    return () => clearTimeout(t);
  }, [flashEvent]);

  return {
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
    refreshScorecards,
  };
}
