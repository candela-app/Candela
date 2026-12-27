/** Games whose scoring was corrected, with the version of the corrected scores. Every other game is at 1. */
export const CORRECTED_SCORING: Partial<Record<string, number>> = {
  bee_tracing: 2,
  mobile_target: 2,
  location_memory: 2,
  direction_sense: 2,
  pursuit: 2,
};

export const scoringVersion = (gameId: string): number => CORRECTED_SCORING[gameId] ?? 1;

/** Its score cannot be compared with newer ones of the same game. A row without a version is not judged. */
export const isEarlierScoring = (row: { gameId: string; metricsVersion?: number | null }): boolean =>
  row.metricsVersion != null && row.metricsVersion < scoringVersion(row.gameId);

/** For a screen that shows several sessions together. Null when none uses the earlier scoring. */
export function earlierScoringNote(
  rows: ReadonlyArray<{ gameId: string; metricsVersion?: number | null; recordedAt: string }>,
): string | null {
  const last = rows
    .filter(isEarlierScoring)
    .map((row) => row.recordedAt)
    .sort()
    .pop();
  if (!last) return null;
  const date = new Date(last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Some scoring was corrected. Sessions with the earlier scoring (the last one is from ${date}) cannot be compared with newer ones. A lower score after them may come from the correction, not from the Spark.`;
}
