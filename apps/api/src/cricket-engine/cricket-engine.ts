import {
  BALLS_PER_OVER,
  MAX_WICKETS_PER_INNINGS,
  T20_OVERS_PER_INNINGS,
} from '@krikbuzz/config';
import type {
  BatterSnapshot,
  BowlerSnapshot,
  ExtraType,
  FallOfWicket,
  OverSummaryStat,
  PartnershipSnapshot,
  ScoreboardSnapshot,
  WicketType,
} from '@krikbuzz/shared-types';

export interface EnginePlayer {
  id: string;
  name: string;
  role: string;
  battingOrder: number;
}

export interface EngineTeam {
  id: string;
  name: string;
  shortName: string;
  color: string;
}

export interface BatterStats {
  id: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string | null;
}

export interface BowlerStats {
  id: string;
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
}

export interface EngineState {
  matchCycle: number;
  inningsId: number;
  displayInnings: 1 | 2;
  battingTeam: EngineTeam;
  bowlingTeam: EngineTeam;
  battingOrder: EnginePlayer[];
  bowlerPool: EnginePlayer[];
  target: number | null;

  runs: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
  extras: number;
  extrasBreakdown: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };

  strikerId: string;
  nonStrikerId: string;
  currentBowlerId: string;
  lastBowlerId: string | null;
  nextBatterIndex: number;
  currentOverLocked: number; // 1-based over number locked by its first delivery (including illegal)
  currentOverDeliveries: number; // total deliveries (legal + illegal) in current over
  currentOverRuns: number;
  currentOverWickets: number;
  currentOverBalls: string[];

  batterStats: Record<string, BatterStats>;
  bowlerStats: Record<string, BowlerStats>;
  recentBalls: string[];
  overSummaries: OverSummaryStat[];
  fallOfWickets: FallOfWicket[];
  partnershipRuns: number;
  partnershipBalls: number;

  inningsComplete: boolean;
  resultText: string | null;
  winnerShort: string | null;
}

export interface GeneratedDelivery {
  over: number; // 1-based
  ballInOver: number; // 1-based delivery index within the over
  batterId: string;
  batter: string;
  bowlerId: string;
  bowler: string;
  batRuns: number;
  extras: number;
  extraType: ExtraType | null;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatter: string | null;
  label: string;
  description: string;
  fallbackCommentary: string;
  overLockedJustNow: boolean;
  overCompleted: boolean;
  completedOverNumber: number | null;
  completedOverRuns: number | null;
  inningsCompleted: boolean;
  scoreboard: ScoreboardSnapshot;
  nextState: EngineState;
}

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / BALLS_PER_OVER);
  const rem = legalBalls % BALLS_PER_OVER;
  return `${completed}.${rem}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round(((runs * 6) / legalBalls) * 100) / 100;
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Math.round((runs / balls) * 10000) / 100;
}

export function calculateEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round(((runs * 6) / legalBalls) * 100) / 100;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createInitialInningsState(params: {
  matchCycle: number;
  inningsId: number;
  displayInnings: 1 | 2;
  battingTeam: EngineTeam;
  bowlingTeam: EngineTeam;
  battingPlayers: EnginePlayer[];
  bowlingPlayers: EnginePlayer[];
  target: number | null;
}): EngineState {
  const sortedBatters = [...params.battingPlayers].sort((a, b) => a.battingOrder - b.battingOrder);
  const preferredBowlers = [...params.bowlingPlayers].filter(
    (p) => p.role === 'bowler' || p.role === 'all_rounder',
  );
  const bowlerPool = preferredBowlers.length >= 4 ? preferredBowlers : [...params.bowlingPlayers];

  const batterStats: Record<string, BatterStats> = {};
  for (const p of sortedBatters) {
    batterStats[p.id] = {
      id: p.id,
      name: p.name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: null,
    };
  }

  const bowlerStats: Record<string, BowlerStats> = {};
  for (const p of bowlerPool) {
    bowlerStats[p.id] = {
      id: p.id,
      name: p.name,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
    };
  }

  return {
    matchCycle: params.matchCycle,
    inningsId: params.inningsId,
    displayInnings: params.displayInnings,
    battingTeam: params.battingTeam,
    bowlingTeam: params.bowlingTeam,
    battingOrder: sortedBatters,
    bowlerPool,
    target: params.target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    totalDeliveries: 0,
    extras: 0,
    extrasBreakdown: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    strikerId: sortedBatters[0].id,
    nonStrikerId: sortedBatters[1].id,
    currentBowlerId: bowlerPool[0].id,
    lastBowlerId: null,
    nextBatterIndex: 2,
    currentOverLocked: 0,
    currentOverDeliveries: 0,
    currentOverRuns: 0,
    currentOverWickets: 0,
    currentOverBalls: [],
    batterStats,
    bowlerStats,
    recentBalls: [],
    overSummaries: [],
    fallOfWickets: [],
    partnershipRuns: 0,
    partnershipBalls: 0,
    inningsComplete: false,
    resultText: null,
    winnerShort: null,
  };
}

export function buildScoreboardSnapshot(state: EngineState): ScoreboardSnapshot {
  const maxLegalBalls = T20_OVERS_PER_INNINGS * BALLS_PER_OVER;
  const remainingBalls = Math.max(0, maxLegalBalls - state.legalBalls);
  const runsNeeded =
    state.target !== null ? Math.max(0, state.target - state.runs) : null;
  const requiredRunRate =
    state.target !== null && remainingBalls > 0
      ? calculateRunRate(runsNeeded ?? 0, remainingBalls)
      : state.target !== null && runsNeeded === 0
        ? 0
        : null;

  const strikerRaw = state.batterStats[state.strikerId];
  const nonStrikerRaw = state.batterStats[state.nonStrikerId];
  const bowlerRaw = state.bowlerStats[state.currentBowlerId];

  const striker: BatterSnapshot | null = strikerRaw
    ? {
        id: strikerRaw.id,
        name: strikerRaw.name,
        runs: strikerRaw.runs,
        balls: strikerRaw.balls,
        fours: strikerRaw.fours,
        sixes: strikerRaw.sixes,
        strikeRate: calculateStrikeRate(strikerRaw.runs, strikerRaw.balls),
        isOut: strikerRaw.isOut,
        dismissalText: strikerRaw.dismissalText,
      }
    : null;

  const nonStriker: BatterSnapshot | null = nonStrikerRaw
    ? {
        id: nonStrikerRaw.id,
        name: nonStrikerRaw.name,
        runs: nonStrikerRaw.runs,
        balls: nonStrikerRaw.balls,
        fours: nonStrikerRaw.fours,
        sixes: nonStrikerRaw.sixes,
        strikeRate: calculateStrikeRate(nonStrikerRaw.runs, nonStrikerRaw.balls),
        isOut: nonStrikerRaw.isOut,
        dismissalText: nonStrikerRaw.dismissalText,
      }
    : null;

  const bowler: BowlerSnapshot | null = bowlerRaw
    ? {
        id: bowlerRaw.id,
        name: bowlerRaw.name,
        legalBalls: bowlerRaw.legalBalls,
        overs: formatOvers(bowlerRaw.legalBalls),
        runs: bowlerRaw.runs,
        wickets: bowlerRaw.wickets,
        economy: calculateEconomy(bowlerRaw.runs, bowlerRaw.legalBalls),
      }
    : null;

  const partnership: PartnershipSnapshot | null =
    strikerRaw && nonStrikerRaw
      ? {
          batterOne: strikerRaw.name,
          batterTwo: nonStrikerRaw.name,
          runs: state.partnershipRuns,
          balls: state.partnershipBalls,
        }
      : null;

  const nextOver = state.currentOverLocked + 1;
  const nextPredictableOver =
    !state.inningsComplete && nextOver <= T20_OVERS_PER_INNINGS ? nextOver : null;

  return {
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: formatOvers(state.legalBalls),
    runRate: calculateRunRate(state.runs, state.legalBalls),
    requiredRunRate,
    target: state.target,
    runsNeeded,
    remainingBalls,
    extras: state.extras,
    extrasBreakdown: { ...state.extrasBreakdown },
    battingTeamId: state.battingTeam.id,
    battingTeam: state.battingTeam.name,
    battingShort: state.battingTeam.shortName,
    battingColor: state.battingTeam.color,
    bowlingTeamId: state.bowlingTeam.id,
    bowlingTeam: state.bowlingTeam.name,
    bowlingShort: state.bowlingTeam.shortName,
    bowlingColor: state.bowlingTeam.color,
    displayInnings: state.displayInnings,
    inningsId: state.inningsId,
    matchCycle: state.matchCycle,
    striker,
    nonStriker,
    bowler,
    recentBalls: [...state.recentBalls],
    partnership,
    currentOverLocked: state.currentOverLocked,
    nextPredictableOver,
    resultText: state.resultText,
    winnerShort: state.winnerShort,
  };
}

export interface ForcedOutcome {
  batRuns?: number;
  extras?: number;
  extraType?: ExtraType | null;
  isWicket?: boolean;
  wicketType?: WicketType | null;
}

/**
 * Generates the next valid T20 delivery deterministically given an optional
 * PRNG function (defaults to Math.random) or an explicit forced outcome for tests.
 */
export function generateNextDelivery(
  current: EngineState,
  rng: () => number = Math.random,
  forced?: ForcedOutcome,
): GeneratedDelivery {
  const state: EngineState = JSON.parse(JSON.stringify(current)) as EngineState;
  const over = Math.floor(state.legalBalls / BALLS_PER_OVER) + 1;
  const overLockedJustNow = state.currentOverLocked < over;
  if (overLockedJustNow) {
    state.currentOverLocked = over;
  }

  const batter = state.batterStats[state.strikerId];
  const bowler = state.bowlerStats[state.currentBowlerId];
  const ballInOver = state.currentOverDeliveries + 1;

  // Choose realistic T20 delivery outcome
  let batRuns = 0;
  let extras = 0;
  let extraType: ExtraType | null = null;
  let isWicket = false;
  let wicketType: WicketType | null = null;

  if (forced) {
    batRuns = forced.batRuns ?? 0;
    extras = forced.extras ?? 0;
    extraType = forced.extraType ?? null;
    isWicket = forced.isWicket ?? false;
    wicketType = forced.wicketType ?? null;
    // Enforce valid cricket invariant: no ordinary bowled/caught/lbw/stumped on a no-ball
    if (extraType === 'no_ball' && isWicket && wicketType !== 'run_out') {
      isWicket = false;
      wicketType = null;
    }
    if (extraType === 'wide' && isWicket && wicketType !== 'run_out' && wicketType !== 'stumped') {
      isWicket = false;
      wicketType = null;
    }
  } else {
    const roll = rng();
    if (roll < 0.045) {
      extraType = 'wide';
      extras = 1;
    } else if (roll < 0.065) {
      extraType = 'no_ball';
      extras = 1;
      // Occasionally batter hits boundary off a no-ball (free run off bat)
      const hitRoll = rng();
      if (hitRoll < 0.15) batRuns = 4;
      else if (hitRoll < 0.25) batRuns = 1;
    } else if (roll < 0.085) {
      extraType = rng() < 0.5 ? 'bye' : 'leg_bye';
      extras = rng() < 0.75 ? 1 : 2;
    } else if (roll < 0.145) {
      isWicket = true;
      const wTypes: WicketType[] = ['caught', 'bowled', 'lbw', 'run_out', 'stumped'];
      const wRoll = rng();
      wicketType =
        wRoll < 0.52
          ? wTypes[0]
          : wRoll < 0.74
            ? wTypes[1]
            : wRoll < 0.87
              ? wTypes[2]
              : wRoll < 0.95
                ? wTypes[3]
                : wTypes[4];
    } else if (roll < 0.42) {
      batRuns = 0;
    } else if (roll < 0.72) {
      batRuns = 1;
    } else if (roll < 0.82) {
      batRuns = 2;
    } else if (roll < 0.84) {
      batRuns = 3;
    } else if (roll < 0.945) {
      batRuns = 4;
    } else {
      batRuns = 6;
    }
  }

  const isLegal = extraType !== 'wide' && extraType !== 'no_ball';
  const totalRuns = batRuns + extras;

  // Apply team & extras stats
  state.runs += totalRuns;
  state.extras += extras;
  state.totalDeliveries += 1;
  state.currentOverDeliveries += 1;
  state.currentOverRuns += totalRuns;

  if (extraType === 'wide') state.extrasBreakdown.wides += extras;
  else if (extraType === 'no_ball') state.extrasBreakdown.noBalls += extras;
  else if (extraType === 'bye') state.extrasBreakdown.byes += extras;
  else if (extraType === 'leg_bye') state.extrasBreakdown.legByes += extras;

  // Apply batter stats
  if (extraType !== 'wide') {
    batter.balls += 1;
    batter.runs += batRuns;
    if (batRuns === 4) batter.fours += 1;
    if (batRuns === 6) batter.sixes += 1;
  }

  // Apply bowler stats (byes/leg-byes are not charged to the bowler)
  if (isLegal) {
    bowler.legalBalls += 1;
    state.legalBalls += 1;
    state.partnershipBalls += 1;
  }
  const runsChargedToBowler =
    extraType === 'bye' || extraType === 'leg_bye' ? 0 : totalRuns;
  bowler.runs += runsChargedToBowler;
  state.partnershipRuns += totalRuns;

  // Label & factual description
  let label = String(totalRuns);
  let description = '';
  let fallbackCommentary = '';
  let dismissedBatter: string | null = null;

  if (isWicket && wicketType) {
    label = 'W';
    state.wickets += 1;
    state.currentOverWickets += 1;
    dismissedBatter = batter.name;
    batter.isOut = true;
    batter.dismissalText =
      wicketType === 'run_out'
        ? `run out`
        : wicketType === 'bowled'
          ? `b ${bowler.name}`
          : wicketType === 'lbw'
            ? `lbw b ${bowler.name}`
            : wicketType === 'stumped'
              ? `st b ${bowler.name}`
              : `c fielder b ${bowler.name}`;
    if (wicketType !== 'run_out') {
      bowler.wickets += 1;
    }

    state.fallOfWickets.push({
      wicketNumber: state.wickets,
      score: state.runs,
      overs: formatOvers(state.legalBalls),
      batterName: batter.name,
      dismissalText: batter.dismissalText,
    });

    description = `WICKET! ${batter.name} out (${wicketType}) off ${bowler.name}.`;
    fallbackCommentary = `${bowler.name} removes ${batter.name} (${wicketType}). ${state.battingTeam.shortName} are ${state.runs}/${state.wickets}.`;

    state.partnershipRuns = 0;
    state.partnershipBalls = 0;

    if (state.wickets < MAX_WICKETS_PER_INNINGS && state.nextBatterIndex < state.battingOrder.length) {
      state.strikerId = state.battingOrder[state.nextBatterIndex].id;
      state.nextBatterIndex += 1;
    }
  } else if (extraType === 'wide') {
    label = extras > 1 ? `${extras}Wd` : 'Wd';
    description = `Wide ball from ${bowler.name} (+${extras} extra).`;
    fallbackCommentary = `${bowler.name} delivers a wide to ${batter.name}. ${extras} extra run added; ${state.runs}/${state.wickets}.`;
  } else if (extraType === 'no_ball') {
    label = batRuns > 0 ? `${batRuns}+Nb` : 'Nb';
    description = `No ball from ${bowler.name} (+${totalRuns} run${totalRuns === 1 ? '' : 's'}).`;
    fallbackCommentary = `No ball bowled by ${bowler.name} to ${batter.name}; ${totalRuns} total run${totalRuns === 1 ? '' : 's'} added.`;
  } else if (extraType === 'bye' || extraType === 'leg_bye') {
    const tag = extraType === 'bye' ? 'b' : 'lb';
    label = `${extras}${tag}`;
    const pretty = extraType === 'bye' ? 'bye' : 'leg bye';
    description = `${extras} ${pretty}${extras === 1 ? '' : 's'} off ${bowler.name}.`;
    fallbackCommentary = `${extras} ${pretty}${extras === 1 ? '' : 's'} taken from ${bowler.name}'s delivery to ${batter.name}.`;
  } else if (batRuns === 6) {
    label = '6';
    description = `SIX! ${batter.name} hits ${bowler.name} for 6 runs.`;
    fallbackCommentary = `${batter.name} scores 6 runs off ${bowler.name}. Score moves to ${state.runs}/${state.wickets}.`;
  } else if (batRuns === 4) {
    label = '4';
    description = `FOUR! ${batter.name} hits ${bowler.name} for 4 runs.`;
    fallbackCommentary = `${batter.name} scores 4 runs off ${bowler.name}. Score moves to ${state.runs}/${state.wickets}.`;
  } else if (batRuns === 0) {
    label = '0';
    description = `Dot ball from ${bowler.name} to ${batter.name}.`;
    fallbackCommentary = `No run scored as ${bowler.name} bowls a dot ball to ${batter.name}.`;
  } else {
    label = String(batRuns);
    description = `${batter.name} takes ${batRuns} run${batRuns === 1 ? '' : 's'} off ${bowler.name}.`;
    fallbackCommentary = `${batter.name} adds ${batRuns} run${batRuns === 1 ? '' : 's'} off ${bowler.name}. Score is ${state.runs}/${state.wickets}.`;
  }

  // Rotate strike on odd running runs (bat runs or byes/leg-byes)
  const runningRuns = extraType === 'bye' || extraType === 'leg_bye' ? extras : batRuns;
  if (!isWicket && runningRuns % 2 === 1) {
    const tmp = state.strikerId;
    state.strikerId = state.nonStrikerId;
    state.nonStrikerId = tmp;
  }

  state.currentOverBalls.push(label);
  state.recentBalls = [...state.recentBalls, label].slice(-18);

  // Check over completion (6 legal balls)
  const overCompleted = isLegal && state.legalBalls % BALLS_PER_OVER === 0;
  let completedOverNumber: number | null = null;
  let completedOverRuns: number | null = null;

  if (overCompleted) {
    completedOverNumber = over;
    completedOverRuns = state.currentOverRuns;
    state.overSummaries.push({
      over,
      runs: state.currentOverRuns,
      wickets: state.currentOverWickets,
      balls: [...state.currentOverBalls],
    });
    state.currentOverDeliveries = 0;
    state.currentOverRuns = 0;
    state.currentOverWickets = 0;
    state.currentOverBalls = [];

    // Rotate strike at end of over
    const tmp = state.strikerId;
    state.strikerId = state.nonStrikerId;
    state.nonStrikerId = tmp;

    // Switch bowler (never same bowler back-to-back)
    state.lastBowlerId = state.currentBowlerId;
    const candidates = state.bowlerPool.filter((b) => b.id !== state.lastBowlerId);
    const nextIdx = (over - 1) % candidates.length;
    state.currentBowlerId = candidates[nextIdx].id;
  }

  // Check innings completion
  const maxLegalBalls = T20_OVERS_PER_INNINGS * BALLS_PER_OVER;
  const targetChased = state.target !== null && state.runs >= state.target;
  const allOut = state.wickets >= MAX_WICKETS_PER_INNINGS;
  const oversFinished = state.legalBalls >= maxLegalBalls;

  if (targetChased || allOut || oversFinished) {
    state.inningsComplete = true;
    // Save partial over summary if innings ended mid-over
    if (!overCompleted && state.currentOverBalls.length > 0) {
      state.overSummaries.push({
        over,
        runs: state.currentOverRuns,
        wickets: state.currentOverWickets,
        balls: [...state.currentOverBalls],
      });
    }
    if (state.displayInnings === 2 && state.target !== null) {
      if (targetChased) {
        const wicketsLeft = MAX_WICKETS_PER_INNINGS - state.wickets;
        state.winnerShort = state.battingTeam.shortName;
        state.resultText = `${state.battingTeam.name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
      } else if (state.runs === state.target - 1) {
        state.winnerShort = null;
        state.resultText = `Match tied! Both teams finished on ${state.runs}`;
      } else {
        const margin = state.target - 1 - state.runs;
        state.winnerShort = state.bowlingTeam.shortName;
        state.resultText = `${state.bowlingTeam.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }
  }

  const scoreboard = buildScoreboardSnapshot(state);

  return {
    over,
    ballInOver,
    batterId: batter.id,
    batter: batter.name,
    bowlerId: bowler.id,
    bowler: bowler.name,
    batRuns,
    extras,
    extraType,
    totalRuns,
    isLegal,
    isWicket,
    wicketType,
    dismissedBatter,
    label,
    description,
    fallbackCommentary,
    overLockedJustNow,
    overCompleted,
    completedOverNumber,
    completedOverRuns,
    inningsCompleted: state.inningsComplete,
    scoreboard,
    nextState: state,
  };
}
