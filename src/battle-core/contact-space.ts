import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";

export const forwardOf = (origin: Point, target: Point, forward: Point): boolean =>
  (target.x - origin.x) * forward.x + (target.y - origin.y) * forward.y > 0;

export function segmentDistance(from: Point, to: Point, point: Point): number {
  const dx = to.x - from.x, dy = to.y - from.y;
  const t = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t);
}

/** Only reject autonomous movement. Physics can still resolve contact or knockback. */
export function bodyPathClear(unit: Soldier, to: Point, index: SpatialIndex, requireFreeEnd = false,
  from: Point = unit, leavingContact = true, friendlyScale = 1, enemyScale = 1,
  friendlyRadius = (u: Soldier) => u.stats.radius): boolean {
  const reach = Math.hypot(from.x - to.x, from.y - to.y);
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
  for (const team of [0, 1] as const) for (const other of index.nearby(mx, my, reach / 2 + unit.stats.radius, team)) {
    if (other.hp <= 0 || other.id === unit.id) continue;
    const clearance = team === unit.team
      ? (friendlyRadius(unit) + friendlyRadius(other)) * friendlyScale
      : (unit.stats.radius + other.stats.radius) * enemyScale;
    const start = leavingContact ? Math.hypot(from.x - other.x, from.y - other.y) : clearance;
    if (requireFreeEnd && Math.hypot(to.x - other.x, to.y - other.y) < clearance) return false;
    // A body already touching may leave contact, but cannot cross further in.
    if (segmentDistance(from, to, other) + 0.001 < Math.min(start, clearance)) return false;
  }
  return true;
}
