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
