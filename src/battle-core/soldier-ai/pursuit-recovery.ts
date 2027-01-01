import type { Point, Soldier } from "../domain";
import { angleDelta } from "../movement-policy";

type Recovery = NonNullable<NonNullable<Soldier["mountedTurn"]>["recovery"]>;
const offsets = [0, .52, -.52, 1, -1, 1.35, -1.35];

// Use the pre-movement squad snapshot. Never extrapolate a centroid jump
// caused by casualties, or carry momentum from a different squad order.
export function recoveryStep(unit: Soldier, prior: Recovery, current: Recovery,
  nearbyEnemy: () => boolean, clear: (point: Point) => boolean): Point | undefined {
  const remaining = prior.remaining > 1 ? prior.remaining - 1 : current.idle >= 5 ? 8 : 0;
  const r = unit.stats.radius;
  const minGap = current.count <= 3 ? 25 : 22;
  if (!remaining || Math.hypot(current.x - unit.x, current.y - unit.y) <= minGap * r || nearbyEnemy()) return;
  const dx = current.x - prior.x, dy = current.y - prior.y;
  const lead = prior.count === current.count && Math.hypot(dx, dy) < r ? 3 : 0;
  const bearing = Math.atan2(current.x - unit.x + lead * dx, unit.y - current.y - lead * dy);
  const route = probe(unit, bearing, clear, true);
  if (!route) return;
  current.remaining = remaining;
  return route.point;
}

// Reserve a short correction for a vacant waypoint that would send the
// rider back across its own approach. Keep distant formation travel intact.
export function slotBearing(unit: Soldier, bearing: number, aim: number, goal: Point, local: number,
  nearby: (radius: number) => boolean, clear: (point: Point) => boolean): number {
  const distance = Math.hypot(goal.x - unit.x, goal.y - unit.y);
  const r = unit.stats.radius;
  if (unit.chargeDistance >= r || distance <= 27 * r) return aim;
  const alignment = Math.cos(aim - bearing);
  if (alignment >= -.9 && (alignment >= -.1 || Math.cos(aim - unit.heading) >= -.35)) return aim;
  // Do not start a new turn for a distant front once the order has
  // settled. A continuous correction can finish against the same front.
  const far = distance > 2 * local + 8 * r, turn = unit.mountedTurn;
  if (far && (turn?.orderTicks ?? 0) >= 6 && !turn?.previousSlotAdjustment) return aim;
  if (!nearby(far ? 8 * r : 16 * r)) return aim;
  if (turn) turn.slotAdjusted = true;
  return probe(unit, bearing, clear, false)?.angle ?? aim;
}

export function probe(unit: Soldier, bearing: number, clear: (point: Point) => boolean, wide: boolean) {
  const r = unit.stats.radius;
  const side = Math.sign(angleDelta(unit.heading, bearing)) || 1;
  for (const offset of offsets) {
    if (!wide && Math.abs(offset) > 1) break;
    const angle = bearing + side * offset;
    const point = { x: unit.x + Math.sin(angle) * r * 1.25, y: unit.y - Math.cos(angle) * r * 1.25 };
    if (clear(point)) return { point, angle };
  }
}
