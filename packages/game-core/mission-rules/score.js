import { MatchOutcome, SCORE, ScoreKey } from '@signal-lost/shared';

// Success: escaped with every research sample. Partial success: escaped with fewer. Failure: did not escape.
export function missionOutcome({ escaped, samples, totalSamples }) {
  if (!escaped) return MatchOutcome.FAILURE;
  return samples >= totalSamples ? MatchOutcome.SUCCESS : MatchOutcome.PARTIAL_SUCCESS;
}

// Objective points are kept even when the mission fails. Escape, time and health only count for an escape.
// Every line is always listed, so the results screen can say why a line is zero.
export function scoreMission({ generator, terminals, samples, escaped, remainingMs, health }) {
  const seconds = escaped ? Math.max(0, Math.floor(remainingMs / 1000)) : 0;
  const points = escaped ? Math.max(0, Math.round(health)) : 0;
  const breakdown = [
    { key: ScoreKey.GENERATOR, points: generator ? SCORE.GENERATOR : 0, earned: Boolean(generator) },
    { key: ScoreKey.TERMINALS, points: terminals * SCORE.PER_TERMINAL, earned: terminals > 0, amount: terminals },
    { key: ScoreKey.RESEARCH_DATA, points: samples * SCORE.PER_SAMPLE, earned: samples > 0, amount: samples },
    { key: ScoreKey.ESCAPE, points: escaped ? SCORE.ESCAPE : 0, earned: Boolean(escaped) },
    { key: ScoreKey.TIME_BONUS, points: seconds * SCORE.PER_SECOND_LEFT, earned: Boolean(escaped), amount: seconds },
    { key: ScoreKey.HEALTH_BONUS, points: points * SCORE.PER_HEALTH_POINT, earned: Boolean(escaped), amount: points },
  ];
  return { score: breakdown.reduce((sum, line) => sum + line.points, 0), breakdown };
}
