import { Injectable, NotFoundException } from '@nestjs/common';
import { ASK_INSUFFICIENT_DATA_MESSAGE } from '@krikbuzz/config';
import type { AskMatchResponse } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { isPromptInjectionAttempt } from '../common/security';
import {
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
  type EngineState,
} from '../cricket-engine/cricket-engine';

export type MatchToolName =
  | 'get_match_score'
  | 'get_top_scorer'
  | 'get_top_wicket_taker'
  | 'get_batting_scorecard'
  | 'get_bowling_scorecard'
  | 'get_recent_deliveries'
  | 'get_over_summary'
  | 'get_boundary_statistics'
  | 'get_required_run_rate'
  | 'get_prediction_leaderboard'
  | 'unsupported';

export function classifyMatchIntent(question: string): MatchToolName {
  const q = question.toLowerCase();

  if (/\b(leaderboard|leading\s+the\s+prediction|top\s+predictor|prediction\s+rank)\b/.test(q)) {
    return 'get_prediction_leaderboard';
  }
  if (/\b(required\s+run\s+rate|rrr|runs?\s+needed|how\s+many\s+runs?\s+does|target|chase|chasing)\b/.test(q)) {
    return 'get_required_run_rate';
  }
  if (/\b(top\s+scorer|highest\s+scorer|most\s+runs|leading\s+scorer|highest\s+strike\s+rate|best\s+batter|best\s+strike\s+rate)\b/.test(q)) {
    return 'get_top_scorer';
  }
  if (/\b(most\s+wickets|top\s+wicket|leading\s+wicket|best\s+bowler|most\s+economical|best\s+economy|wicket\s+taker)\b/.test(q)) {
    return 'get_top_wicket_taker';
  }
  if (/\b(six(es)?|four(s)?|boundar(y|ies))\b/.test(q)) {
    return 'get_boundary_statistics';
  }
  if (/\b(last\s+over|previous\s+over|recent\s+over|over\s+\d+)\b/.test(q)) {
    return 'get_over_summary';
  }
  if (/\b(last\s+ball|recent\s+deliver|last\s+few\s+balls|what\s+just\s+happened)\b/.test(q)) {
    return 'get_recent_deliveries';
  }
  if (/\b(batting\s+scorecard|all\s+batters|who\s+is\s+batting|current\s+batters)\b/.test(q)) {
    return 'get_batting_scorecard';
  }
  if (/\b(bowling\s+scorecard|bowling\s+figures|who\s+is\s+bowling|current\s+bowler)\b/.test(q)) {
    return 'get_bowling_scorecard';
  }
  if (/\b(score|run\s+rate|crr|overs?|wickets?|extras?|match\s+status|winning|how\s+many\s+runs)\b/.test(q)) {
    return 'get_match_score';
  }
  return 'unsupported';
}

/**
 * Grounded Ask the Match engine:
 * - Zero arbitrary SQL access for any model
 * - Blocks prompt-injection attempts deterministically
 * - Executes strictly approved PostgreSQL statistics tools at a captured snapshot seq
 * - Renders numeric answers from verified server templates (prevents hallucinations)
 */
@Injectable()
export class AskMatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leaderboard: LeaderboardService,
  ) {}

  async answerQuestion(matchId: string, question: string): Promise<AskMatchResponse> {
    const now = new Date().toISOString();

    if (isPromptInjectionAttempt(question)) {
      return {
        answer: ASK_INSUFFICIENT_DATA_MESSAGE,
        grounded: true,
        toolUsed: 'blocked_prompt_injection',
        snapshotSeq: null,
        timestamp: now,
      };
    }

    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        innings: {
          orderBy: { inningsId: 'desc' },
          take: 2,
          include: { battingTeam: true, bowlingTeam: true },
        },
      },
    });

    if (!match) {
      throw new NotFoundException(`Match "${matchId}" not found`);
    }

    const tool = classifyMatchIntent(question);
    const snapshotSeq = match.latestSeq;
    const activeInnings = match.innings[0];
    const state = activeInnings?.engineState as EngineState | null;

    if (tool === 'unsupported') {
      return {
        answer: ASK_INSUFFICIENT_DATA_MESSAGE,
        grounded: true,
        toolUsed: null,
        snapshotSeq,
        timestamp: now,
      };
    }

    if (tool === 'get_prediction_leaderboard') {
      const board = await this.leaderboard.getLeaderboard(matchId);
      if (board.leaderboard.length === 0) {
        return {
          answer: 'No settled predictions have been recorded on the leaderboard yet.',
          grounded: true,
          toolUsed: tool,
          snapshotSeq,
          timestamp: now,
        };
      }
      const top = board.leaderboard[0];
      return {
        answer: `${top.name} is leading the prediction leaderboard with ${top.points} points (${top.correctPredictions}/${top.totalPredictions} correct, ${top.accuracy}% accuracy).`,
        grounded: true,
        toolUsed: tool,
        snapshotSeq,
        timestamp: now,
      };
    }

    if (!state || !activeInnings) {
      return {
        answer: ASK_INSUFFICIENT_DATA_MESSAGE,
        grounded: true,
        toolUsed: tool,
        snapshotSeq,
        timestamp: now,
      };
    }

    let answer = ASK_INSUFFICIENT_DATA_MESSAGE;

    switch (tool) {
      case 'get_match_score': {
        const overs = formatOvers(state.legalBalls);
        const crr = calculateRunRate(state.runs, state.legalBalls);
        const targetPart =
          state.target !== null
            ? ` Target: ${state.target} (${Math.max(0, state.target - state.runs)} needed from ${Math.max(0, 120 - state.legalBalls)} balls).`
            : '';
        answer = `${state.battingTeam.name} are ${state.runs}/${state.wickets} in ${overs} overs (CRR: ${crr}).${targetPart}`;
        break;
      }

      case 'get_top_scorer': {
        const batters = Object.values(state.batterStats).filter((b) => b.balls > 0 || b.runs > 0);
        if (batters.length === 0) break;
        const asksSr = /strike\s+rate/.test(question.toLowerCase());
        const sorted = asksSr
          ? [...batters].sort(
              (a, b) =>
                calculateStrikeRate(b.runs, b.balls) - calculateStrikeRate(a.runs, a.balls),
            )
          : [...batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
        const top = sorted[0];
        const sr = calculateStrikeRate(top.runs, top.balls);
        answer = asksSr
          ? `${top.name} has the highest strike rate at ${sr} (${top.runs} runs off ${top.balls} balls).`
          : `${top.name} is the top scorer with ${top.runs} runs off ${top.balls} balls (SR ${sr}, ${top.fours} fours, ${top.sixes} sixes).`;
        break;
      }

      case 'get_top_wicket_taker': {
        const bowlers = Object.values(state.bowlerStats).filter((b) => b.legalBalls > 0);
        if (bowlers.length === 0) break;
        const asksEcon = /econom/.test(question.toLowerCase());
        const sorted = asksEcon
          ? [...bowlers].sort(
              (a, b) =>
                calculateEconomy(a.runs, a.legalBalls) - calculateEconomy(b.runs, b.legalBalls),
            )
          : [...bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
        const top = sorted[0];
        const ov = formatOvers(top.legalBalls);
        const econ = calculateEconomy(top.runs, top.legalBalls);
        if (!asksEcon && top.wickets === 0) {
          answer = `No wickets have fallen yet in this innings. ${top.name} has bowled ${ov} overs conceding ${top.runs} runs (Econ ${econ}).`;
        } else {
          answer = asksEcon
            ? `${top.name} has the best economy rate at ${econ} (${top.wickets}/${top.runs} in ${ov} overs).`
            : `${top.name} leads with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runs} runs in ${ov} overs (Econ ${econ}).`;
        }
        break;
      }

      case 'get_boundary_statistics': {
        const batters = Object.values(state.batterStats);
        const totalFours = batters.reduce((s, b) => s + b.fours, 0);
        const totalSixes = batters.reduce((s, b) => s + b.sixes, 0);
        answer = `In the current innings, ${state.battingTeam.name} have hit ${totalSixes} six${totalSixes === 1 ? '' : 'es'} and ${totalFours} four${totalFours === 1 ? '' : 's'} (${totalFours * 4 + totalSixes * 6} runs in boundaries).`;
        break;
      }

      case 'get_required_run_rate': {
        if (state.target === null) {
          const crr = calculateRunRate(state.runs, state.legalBalls);
          answer = `This is the 1st innings, so there is no target or required run rate yet. ${state.battingTeam.name} are scoring at ${crr} runs per over (${state.runs}/${state.wickets} in ${formatOvers(state.legalBalls)}).`;
        } else {
          const needed = Math.max(0, state.target - state.runs);
          const remBalls = Math.max(0, 120 - state.legalBalls);
          const rrr = remBalls > 0 ? calculateRunRate(needed, remBalls) : 0;
          answer = `${state.battingTeam.name} need ${needed} runs from ${remBalls} balls to reach the target of ${state.target} (RRR: ${rrr}).`;
        }
        break;
      }

      case 'get_over_summary': {
        const overMatch = question.match(/over\s+(\d+)/i);
        const requestedOver = overMatch ? Number(overMatch[1]) : null;
        const summary = requestedOver
          ? state.overSummaries.find((o) => o.over === requestedOver)
          : state.overSummaries[state.overSummaries.length - 1];
        if (!summary) {
          answer =
            state.currentOverBalls.length > 0
              ? `Current over (${state.currentOverLocked}) has ${state.currentOverRuns} runs and ${state.currentOverWickets} wickets so far: ${state.currentOverBalls.join(', ')}.`
              : ASK_INSUFFICIENT_DATA_MESSAGE;
        } else {
          answer = `Over ${summary.over} produced ${summary.runs} run${summary.runs === 1 ? '' : 's'} and ${summary.wickets} wicket${summary.wickets === 1 ? '' : 's'} (${summary.balls.join(', ')}).`;
        }
        break;
      }

      case 'get_recent_deliveries': {
        const recentBalls = await this.prisma.ball.findMany({
          where: { matchId },
          orderBy: { seq: 'desc' },
          take: 6,
        });
        if (recentBalls.length === 0) break;
        const labels = recentBalls
          .reverse()
          .map((b) => `${b.over}.${b.ballInOver}: ${b.label}`)
          .join(' | ');
        answer = `Recent deliveries (latest seq #${snapshotSeq}): ${labels}.`;
        break;
      }

      case 'get_batting_scorecard': {
        const striker = state.batterStats[state.strikerId];
        const nonStriker = state.batterStats[state.nonStrikerId];
        if (!striker && !nonStriker) break;
        const parts = [];
        if (striker) {
          parts.push(`${striker.name}* ${striker.runs} (${striker.balls})`);
        }
        if (nonStriker) {
          parts.push(`${nonStriker.name} ${nonStriker.runs} (${nonStriker.balls})`);
        }
        answer = `At the crease for ${state.battingTeam.name}: ${parts.join(' and ')}. Score: ${state.runs}/${state.wickets} (${formatOvers(state.legalBalls)}).`;
        break;
      }

      case 'get_bowling_scorecard': {
        const bowler = state.bowlerStats[state.currentBowlerId];
        if (!bowler) break;
        answer = `${bowler.name} is currently bowling for ${state.bowlingTeam.name}: ${bowler.wickets}/${bowler.runs} in ${formatOvers(bowler.legalBalls)} overs (Econ ${calculateEconomy(bowler.runs, bowler.legalBalls)}).`;
        break;
      }
    }

    return {
      answer,
      grounded: true,
      toolUsed: tool,
      snapshotSeq,
      timestamp: now,
    };
  }
}
