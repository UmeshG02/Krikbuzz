export const DEMO_MATCH_ID = 'demo';

export const T20_OVERS_PER_INNINGS = 20;
export const BALLS_PER_OVER = 6;
export const MAX_WICKETS_PER_INNINGS = 10;

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];

/**
 * Deterministic scoring matrix for over run predictions.
 * - Exact bucket match: 10 points
 * - Adjacent ("next one") bucket match: 3 points
 * - Opposite buckets (0-5 vs 11+): 0 points
 */
export const PREDICTION_SCORING_MATRIX: Record<PredictionBucket, Record<PredictionBucket, number>> = {
  '0-5': { '0-5': 10, '6-10': 3, '11+': 0 },
  '6-10': { '0-5': 3, '6-10': 10, '11+': 3 },
  '11+': { '0-5': 0, '6-10': 3, '11+': 10 },
};

export function runsToBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
  return PREDICTION_SCORING_MATRIX[actual][predicted];
}

export const CHAT_MAX_LENGTH = 280;
export const CHAT_RATE_LIMIT_MAX = 5;
export const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;

export const ASK_MAX_QUESTION_LENGTH = 240;
export const ASK_INSUFFICIENT_DATA_MESSAGE =
  "I don't have enough match data to answer that question.";

export const SIMULATOR_DEFAULT_INTERVAL_MS = 2_000;
export const WS_HEARTBEAT_INTERVAL_MS = 25_000;
export const WS_MAX_REPLAY_BUFFER = 500;
export const WS_MAX_BUFFERED_BYTES = 1_048_576; // 1 MiB backpressure limit

export const OUTBOX_REDIS_CHANNEL_PREFIX = 'krikbuzz:match:';
export const SIMULATOR_LEADER_LOCK_KEY = 'krikbuzz:simulator:leader';
export const SIMULATOR_LEADER_LOCK_TTL_MS = 4_500;

export const ALLOWED_SIMULATE_ACTIONS = [
  'step',
  'start',
  'pause',
  'resume',
  'next_over',
  'reset_cycle',
] as const;
export type SimulateAction = (typeof ALLOWED_SIMULATE_ACTIONS)[number];
