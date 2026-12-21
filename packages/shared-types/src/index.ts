import type { PredictionBucket } from '@krikbuzz/config';

export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface TeamSummary {
  id: string;
  name: string;
  shortName: string;
  color: string;
  secondaryColor?: string;
}

export interface BatterSnapshot {
  id: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut?: boolean;
  dismissalText?: string | null;
}

export interface BowlerSnapshot {
  id: string;
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface PartnershipSnapshot {
  batterOne: string;
  batterTwo: string;
  runs: number;
  balls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batterName: string;
  dismissalText: string;
}

export interface OverSummaryStat {
  over: number;
  runs: number;
  wickets: number;
  balls: string[];
}

export type ExtraType = 'wide' | 'no_ball' | 'bye' | 'leg_bye';

export type WicketType = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';

export interface ScoreboardSnapshot {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  requiredRunRate: number | null;
  target: number | null;
  runsNeeded: number | null;
  remainingBalls: number;
  extras: number;
  extrasBreakdown: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  battingTeamId: string;
  battingTeam: string;
  battingShort: string;
  battingColor: string;
  bowlingTeamId: string;
  bowlingTeam: string;
  bowlingShort: string;
  bowlingColor: string;
  displayInnings: 1 | 2;
  inningsId: number;
  matchCycle: number;
  striker: BatterSnapshot | null;
  nonStriker: BatterSnapshot | null;
  bowler: BowlerSnapshot | null;
  recentBalls: string[];
  partnership: PartnershipSnapshot | null;
  currentOverLocked: number;
  nextPredictableOver: number | null;
  resultText: string | null;
  winnerShort: string | null;
}

export interface CommentaryItem {
  seq: number;
  text: string;
  fallbackText: string;
  source: 'ai' | 'fallback';
  status: 'PENDING' | 'READY' | 'FAILED';
  provider: string | null;
  updatedAt: string;
}

export interface BallEvent {
  type: 'ball';
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  displayInnings: 1 | 2;
  matchCycle: number;
  over: number;
  ballInOver: number;
  batterId: string;
  batter: string;
  bowlerId: string;
  bowler: string;
  runs: number;
  batRuns: number;
  extras: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatter: string | null;
  label: string;
  description: string;
  scoreboard: ScoreboardSnapshot;
  commentary: CommentaryItem | null;
  timestamp: string;
}

export interface MatchSummary {
  id: string;
  name: string;
  status: 'live' | 'innings_break' | 'completed';
  isSimulated: boolean;
  latestSeq: number;
  currentCycle: number;
  currentInningsId: number;
  displayInnings: 1 | 2;
  homeTeam: TeamSummary;
  awayTeam: TeamSummary;
  scoreboard: ScoreboardSnapshot | null;
  updatedAt: string;
}

export interface InningsScorecard {
  inningsId: number;
  displayInnings: 1 | 2;
  matchCycle: number;
  battingTeam: TeamSummary;
  bowlingTeam: TeamSummary;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: number;
  target: number | null;
  status: string;
  batters: BatterSnapshot[];
  bowlers: BowlerSnapshot[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummaryStat[];
}

export interface PredictionRecord {
  id: string;
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'PENDING' | 'LOCKED' | 'SETTLED' | 'CANCELLED';
  points: number | null;
  actualRuns?: number | null;
  actualBucket?: PredictionBucket | null;
  createdAt: string;
  settledAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  totalPredictions: number;
  exactPredictions: number;
  correctPredictions: number;
  accuracy: number;
}

export interface ChatMessageDto {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface AskMatchResponse {
  answer: string;
  grounded: boolean;
  toolUsed: string | null;
  snapshotSeq: number | null;
  timestamp: string;
}

export interface InningsSummaryDto {
  id: string;
  matchId: string;
  innings: number;
  displayInnings: 1 | 2;
  highlights: [string, string, string];
  source: 'ai' | 'fallback';
  provider: string | null;
  createdAt: string;
}

export interface ModerationResult {
  allowed: boolean;
  category: string;
  reason: string;
}

export type WsServerEvent =
  | BallEvent
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      text: string;
      source: 'ai' | 'fallback';
      provider: string | null;
      timestamp: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessageDto;
      timestamp: string;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
      timestamp: string;
    }
  | {
      type: 'prediction_locked';
      matchId: string;
      innings: number;
      over: number;
      timestamp: string;
    }
  | {
      type: 'prediction_result';
      matchId: string;
      innings: number;
      over: number;
      totalRuns: number;
      actualBucket: PredictionBucket;
      timestamp: string;
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: InningsSummaryDto;
      timestamp: string;
    }
  | {
      type: 'match_result';
      matchId: string;
      winner: string | null;
      resultText: string;
      cycle: number;
      timestamp: string;
    }
  | {
      type: 'match_reset';
      matchId: string;
      newCycle: number;
      newInningsId: number;
      homeTeam: TeamSummary;
      awayTeam: TeamSummary;
      timestamp: string;
    }
  | {
      type: 'replay_complete';
      matchId: string;
      highWatermark: number;
      replayedCount: number;
      timestamp: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
      timestamp: string;
    };
