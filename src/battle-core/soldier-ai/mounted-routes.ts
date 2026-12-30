import type { Point, Soldier } from "../domain";
import { probe } from "./pursuit-recovery";

// Retain physical positions across slot changes, never an old destination.
// Only divert a rider about to cross its own approach after a substantial detour.
export function openRoute(unit: Soldier, trail: readonly Point[], aim: number, step: number,
  bearing: number, clear: (point: Point) => boolean): number | undefined {
  const r = unit.stats.radius;
  const x = unit.x + step * Math.sin(aim), y = unit.y - step * Math.cos(aim);
  let travel = step;
  for (let i = trail.length - 2; i >= 0; i--) {
    const p = trail[i], q = trail[i + 1];
    travel += Math.hypot(q.x - p.x, q.y - p.y);
    if (travel < 3 * r || Math.hypot(x - p.x, y - p.y) >= r) continue;
    // A clear heading toward the current formation takes priority. If another
    // rider occupies it, test either shoulder without displacing the leader.
    return probe(unit, bearing, point =>
      Math.hypot(point.x - p.x, point.y - p.y) > r && clear(point), true)?.angle;
  }
}
