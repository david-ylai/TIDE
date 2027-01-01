import type { Point, Soldier } from "../domain";
import { angleDelta } from "../movement-policy";

const offsets = [0, .52, -.52, 1, -1];

// A released rider can receive a short slot behind it just as the formation
// switches fronts. Preserve the forward course only for a sustained order.
// The probe selects a bearing, never a displacement or extra run-up credit.
export function transitBearing(unit: Soldier, turn: NonNullable<Soldier["mountedTurn"]>, goal: Point,
  slot: number, distance: number, nearbyEnemy: () => boolean, clear: (point: Point) => boolean): number | undefined {
  const r = unit.stats.radius, ticks = turn.orderTicks ?? 0;
  if (unit.kind !== "cavalry" || !unit.chargeSpent || (unit.chargeArmed && !turn.continuing) || unit.attackAt >= 0 ||
      ticks < 2 || distance > 8 * r || Math.hypot(unit.x - goal.x, unit.y - goal.y) <= (turn.continuing ? 15 : 27) * r) return;
  const alignment = Math.cos(turn.bearing - slot);
  // Near another enemy only a near-complete reversal justifies skipping
  // the slot. A milder bend may be the local planner going around a body.
  if (alignment >= 0 || (alignment >= -.95 && (ticks < 6 || nearbyEnemy()))) return;

  const side = Math.sign(angleDelta(unit.heading, turn.bearing)) || 1;
  for (const offset of offsets) {
    const heading = turn.bearing + side * offset;
    const point = {
      x: unit.x + Math.sin(heading) * r * 1.25,
      y: unit.y - Math.cos(heading) * r * 1.25,
    };
    if (clear(point)) return Math.atan2(point.x - unit.x, unit.y - point.y);
  }
}
