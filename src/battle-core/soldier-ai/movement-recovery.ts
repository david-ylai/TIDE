import { aiTiming } from "./ai-config";
import type { Point, Soldier } from "../domain";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import type { BattleRules } from "../rules";

export function createMovementRecovery(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  /** Recovery is a bounded local detour request, not a speed boost or collision bypass. */
  function recoverBlockedMovement(
    unit: Soldier,
    goal: Point,
    index: SpatialIndex,
    terrain: BattleTerrain,
    time: number,
  ): boolean {
    if (
      unit.stats.speed <= 0 ||
      Math.hypot(goal.x - unit.x, goal.y - unit.y) <= B.slotResume ||
      !terrain.isFree(goal, unit.stats.radius)
    ) {
      unit.stuck = undefined;
      return false;
    }
    const adaptive = rules.soldierAI?.recovery && unit.kind !== "archer" && unit.kind !== "cavalry";
    if (adaptive && (unit.garrison || unit.attackAt >= 0)) {
      unit.stuck = undefined;
      return false;
    }
    const progress = unit.stuck;
    const passage = terrain.traversal?.passage;
    const displacement = progress ? Math.hypot(unit.x - progress.x, unit.y - progress.y) : 0;
    const madeProgress = progress && (passage || adaptive
      ? Math.hypot(goal.x - progress.x, goal.y - progress.y) - Math.hypot(goal.x - unit.x, goal.y - unit.y) >= B.stuckProgress
      : displacement >= B.stuckProgress);
    if (
      !progress ||
      madeProgress ||
      Math.hypot(goal.x - progress.goal.x, goal.y - progress.goal.y) >
        B.steeringDetourCap
    ) {
      unit.stuck = {
        x: unit.x,
        y: unit.y,
        since: time,
        retryAt: time + (adaptive ? B.stuckSeconds / aiTiming.firstRetryDivisor : B.stuckSeconds),
        attempts: 0,
        goal: { ...goal },
      };
      return false;
    }
    if (adaptive ? Math.round(time * B.hz) < Math.round(progress.retryAt * B.hz) : time < progress.retryAt) return false;
    if (passage && progress.attempts >= B.stuckMaxAttempts) return false;
    // The extra neighborhood query is paid only at a recovery deadline, not by
    // every marching soldier on every simulation tick.
    const enemy = index.nearest(
      unit,
      unit.stats.radius * 2 + B.steeringQueryPadding,
    );
    if (
      enemy &&
      Math.hypot(enemy.x - unit.x, enemy.y - unit.y) <=
        unit.stats.radius + enemy.stats.radius + B.steeringClearance
    ) {
      unit.stuck = undefined;
      return false;
    }
    progress.attempts = Math.min(B.stuckMaxAttempts, progress.attempts + 1);
    // A crowded lane may open much later; exhausting quick retries is not a permanent stop.
    progress.retryAt =
      time +
      (passage?.recoveryWindow ?? (progress.attempts >= B.stuckMaxAttempts ? B.stuckSeconds : B.stuckRetry));
    unit.avoidance = undefined;
    return true;
  }

  return { recoverBlockedMovement };
}
