import type { Point, Soldier } from "../domain";

export interface MountedCourse {
  direction: Point;
  until: number;
  squad: number;
}

// Keep the rider's own travel through a brief turn. Collision displacement
// must never become the new steering direction.
export function mountedCourse(unit: Soldier, squad: number | undefined, previous: MountedCourse | undefined,
  now: number, lifetime: number): MountedCourse | undefined {
  if (squad === undefined || unit.kind !== "cavalry" || !unit.chargeSpent ||
    unit.chargeArmed || unit.followThrough || unit.coast || unit.recharge) return;
  const travel = unit.intendedTravel;
  if (travel && Math.hypot(travel.x, travel.y) > .12)
    return { direction: travel, until: now + lifetime, squad };
  if (previous?.squad === squad && now < previous.until) return previous;
}

// A local replacement is a single reachable waypoint, never an order to
// retreat for another charge. Leave the normal planner in charge if blocked.
export function continueApproach(unit: Soldier, foe: Soldier, direction: Point, angles: readonly number[],
  legal: (p: Point) => boolean): Point | undefined {
  if (foe.hp <= 0 || foe.team === unit.team) return;
  const start = Math.hypot(foe.x - unit.x, foe.y - unit.y);
  const bearing = Math.atan2(foe.y - unit.y, foe.x - unit.x);
  const stride = unit.stats.radius * 1.25;
  for (const a of angles) {
    const step = { x: unit.x + Math.cos(bearing + a) * stride, y: unit.y + Math.sin(bearing + a) * stride };
    const dot = (step.x - unit.x) * direction.x + (step.y - unit.y) * direction.y;
    if (dot <= 0 || Math.hypot(step.x - foe.x, step.y - foe.y) >= start - stride * .2) continue;
    if (legal(step)) return step;
  }
}

// Reuse the last step's formation bearing only under the same live order.
// The caller checks occupancy and terrain before advancing the existing path.
export function canSkipRearPoint(unit: Soldier, order: number | undefined, foe: Soldier,
  point: Point, next: Point): boolean {
  const turn = unit.mountedTurn, radius = unit.stats.radius;
  if (!turn || turn.squad !== order || unit.kind !== "cavalry" || !unit.moving ||
      !unit.chargeSpent || unit.chargeArmed || unit.chargeDistance >= 2 * radius ||
      foe.hp <= 0 || foe.team === unit.team) return false;

  const dx = point.x - unit.x, dy = point.y - unit.y;
  if (Math.hypot(dx, dy) > radius || Math.cos(Math.atan2(dx, -dy) - turn.bearing) >= -.5)
    return false;
  // Outside local melee planning, trim a rear corner only when the waypoint
  // leads away from the enemy and its successor turns back toward that enemy.
  const gap = Math.hypot(foe.x - unit.x, foe.y - unit.y);
  const detour = Math.hypot(foe.x - point.x, foe.y - point.y);
  return gap > 14 * radius && detour > gap &&
    Math.hypot(foe.x - next.x, foe.y - next.y) < detour;
}
