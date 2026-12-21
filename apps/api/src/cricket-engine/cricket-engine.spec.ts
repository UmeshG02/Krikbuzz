import {
  buildScoreboardSnapshot,
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  createInitialInningsState,
  formatOvers,
  generateNextDelivery,
} from './cricket-engine';

const teamA = { id: 't-a', name: 'Mumbai Strikers', shortName: 'MST', color: '#38BDF8' };
const teamB = { id: 't-b', name: 'Bengaluru Blasters', shortName: 'BBL', color: '#10B981' };

const makePlayers = (prefix: string) =>
  Array.from({ length: 11 }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    name: `${prefix.toUpperCase()} Player ${i + 1}`,
    role: i >= 7 ? 'bowler' : 'batter',
    battingOrder: i + 1,
  }));

describe('Cricket Scoring Engine', () => {
  it('calculates overs from legal deliveries only (17 balls = 2.5)', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(17)).toBe('2.5');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('handles zero legal deliveries safely in run rate and economy', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(1, 0)).toBe(0);
    expect(calculateEconomy(2, 0)).toBe(0);
    expect(calculateStrikeRate(0, 0)).toBe(0);
    expect(calculateRunRate(38, 26)).toBeCloseTo(8.77, 2);
  });

  it('does not count wides or no-balls as legal deliveries', () => {
    const init = createInitialInningsState({
      matchCycle: 1,
      inningsId: 1,
      displayInnings: 1,
      battingTeam: teamA,
      bowlingTeam: teamB,
      battingPlayers: makePlayers('a'),
      bowlingPlayers: makePlayers('b'),
      target: null,
    });

    const d1 = generateNextDelivery(init, () => 0.5, { extraType: 'wide', extras: 1 });
    expect(d1.isLegal).toBe(false);
    expect(d1.scoreboard.legalBalls).toBe(0);
    expect(d1.scoreboard.overs).toBe('0.0');
    expect(d1.scoreboard.runs).toBe(1);
    expect(d1.overLockedJustNow).toBe(true); // First delivery including illegal locks the over

    const d2 = generateNextDelivery(d1.nextState, () => 0.5, {
      extraType: 'no_ball',
      extras: 1,
      batRuns: 4,
    });
    expect(d2.isLegal).toBe(false);
    expect(d2.scoreboard.legalBalls).toBe(0);
    expect(d2.scoreboard.runs).toBe(6);
    expect(d2.overLockedJustNow).toBe(false);
  });

  it('prevents ordinary bowled dismissal on a no-ball', () => {
    const init = createInitialInningsState({
      matchCycle: 1,
      inningsId: 1,
      displayInnings: 1,
      battingTeam: teamA,
      bowlingTeam: teamB,
      battingPlayers: makePlayers('a'),
      bowlingPlayers: makePlayers('b'),
      target: null,
    });

    const d = generateNextDelivery(init, () => 0.5, {
      extraType: 'no_ball',
      extras: 1,
      isWicket: true,
      wicketType: 'bowled',
    });
    expect(d.isWicket).toBe(false);
    expect(d.wicketType).toBeNull();
    expect(d.scoreboard.wickets).toBe(0);
  });

  it('rotates strike on odd runs and completes an over after 6 legal balls', () => {
    let state = createInitialInningsState({
      matchCycle: 1,
      inningsId: 1,
      displayInnings: 1,
      battingTeam: teamA,
      bowlingTeam: teamB,
      battingPlayers: makePlayers('a'),
      bowlingPlayers: makePlayers('b'),
      target: null,
    });
    const openingStriker = state.strikerId;
    const openingBowler = state.currentBowlerId;

    const single = generateNextDelivery(state, () => 0.5, { batRuns: 1 });
    expect(single.nextState.strikerId).not.toBe(openingStriker);
    state = single.nextState;

    for (let i = 0; i < 4; i++) {
      state = generateNextDelivery(state, () => 0.5, { batRuns: 0 }).nextState;
    }

    const sixth = generateNextDelivery(state, () => 0.5, { batRuns: 2 });
    expect(sixth.overCompleted).toBe(true);
    expect(sixth.completedOverNumber).toBe(1);
    expect(sixth.completedOverRuns).toBe(3);
    expect(sixth.scoreboard.overs).toBe('1.0');
    expect(sixth.nextState.currentBowlerId).not.toBe(openingBowler);
  });

  it('completes 2nd innings when target is chased', () => {
    const init = createInitialInningsState({
      matchCycle: 1,
      inningsId: 2,
      displayInnings: 2,
      battingTeam: teamB,
      bowlingTeam: teamA,
      battingPlayers: makePlayers('b'),
      bowlingPlayers: makePlayers('a'),
      target: 5,
    });

    const six = generateNextDelivery(init, () => 0.5, { batRuns: 6 });
    expect(six.inningsCompleted).toBe(true);
    expect(six.scoreboard.winnerShort).toBe('BBL');
    expect(six.scoreboard.resultText).toContain('won by 10 wickets');
    expect(buildScoreboardSnapshot(six.nextState).nextPredictableOver).toBeNull();
  });
});
