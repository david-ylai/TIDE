import type { AIMetrics } from "./ai-metrics";

export type AIResult = ReturnType<AIMetrics["report"]> & {
  id: number;
  result: string;
};

/** Gates use 20Hz timing, 0.7s formation refresh and the 4x AI time budget. */
export function aiFailures(row: AIResult): string[] {
  const failures: string[] = [];
  const require = (condition: boolean, name: string) => {
    if (!condition) failures.push(name);
  };
  require(row.finite &&
    row.populationRetained, "finite coordinates and unchanged population");
  require(row.invalidMeleeStarts === 0, "no out-of-range melee starts");
  require(row.maxSevereOverlapPairs === 0, "no half-radius body overlap");
  require(row.result !==
    "timeout", "battle resolves within existing time limit");
  require(row.contactRatio >=
    (row.id === 8
      ? 0.8
      : 0.9), "participation: 90% open field / 80% bottleneck");
  require(row.stuckAtLastSample ===
    0, "no unresolved movement stall at final sample");
  require(row.contactRetargetDelay.p95 <=
    0.25 + 1e-8, "available-contact retarget p95 <= 5 ticks");
  require(row.eligibleAssignmentDelay.p95 <=
    0.75 + 1e-8, "available-rear assignment p95 <= refresh plus one tick");
  require(row.archerRapidStateChanges ===
    0, "no sub-0.6s fire/retreat oscillation");
  require(row.maxArcherDangerApproachSeconds <=
    0.2 + 1e-8, "no sustained approach into melee danger");
  require(row.failedRoutes === 0, "no expired travelling cavalry route");
  if (row.id === 5)
    require((row.cavalryBacklineRate ?? 0) >=
      0.5, "at least half of dedicated raiders damage backline");
  require(row.aiMs.p95 <= 12.5, "AI p95 within 4x fixed-step budget");
  return failures;
}
