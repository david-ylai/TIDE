import type { Point, Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { SquadPosition } from "../squad-tactics";
import type { BattleRules } from "../rules";

export function createPikeSupport(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  /** One shared screen scan; squad-level goals add no per-soldier spatial searches. */
  function pikeSupportPositions(
    positions: readonly SquadPosition[],
    store: SoldierStore,
  ): Map<number, Point> {
    const screens: [Soldier[], Soldier[]] = [[], []];
    for (const guard of store.units) {
      if (guard.hp <= 0 || guard.hero || guard.kind !== "infantry") continue;
      const enemy = store.get(guard.target);
      const distance = enemy
        ? Math.hypot(enemy.x - guard.x, enemy.y - guard.y)
        : Infinity;
      if (
        enemy &&
        enemy.hp > 0 &&
        enemy.team !== guard.team &&
        (distance <= B.meleeHoldRange ||
          (guard.movementIntent === "engaging" && distance <= B.localEngage))
      )
        screens[guard.team].push(guard);
    }
    const goals = new Map<number, Point>();
    for (const { squad, living } of positions) {
      if (squad.kind !== "spearman") continue;
      const direction = squad.team === 0 ? 1 : -1;
      const candidates = screens[squad.team].filter(
        (guard) =>
          Math.abs(guard.x - squad.x) <= B.pikeSupportMaxLane &&
          (squad.y - guard.y) * direction >= -B.pikeSupportDeadband,
      );
      if (!candidates.length) continue;
      const screen = candidates.reduce((best, guard) => {
        const cost = (u: Soldier) =>
          Math.abs(u.x - squad.x) + Math.abs(u.y - squad.y);
        return cost(guard) < cost(best) ||
          (cost(guard) === cost(best) && guard.id < best.id)
          ? guard
          : best;
      });
      const firstRow = Math.min(...living.map((u) => u.slotY * direction));
      goals.set(squad.id, {
        x: squad.x,
        y:
          Math.min(
            squad.y * direction,
            screen.y * direction + B.pikeSupportOffset - firstRow,
          ) * direction,
      });
    }
    return goals;
  }

  return { pikeSupportPositions };
}
