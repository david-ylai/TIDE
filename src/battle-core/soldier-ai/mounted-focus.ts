import type { Point, Soldier } from "../domain";
import { probe } from "./pursuit-recovery";

type Turn = NonNullable<Soldier["mountedTurn"]>;

// Only correct a contradictory local waypoint. A new squad order is
// allowed to take the rider back over its own path.
export function focusStep(u: Soldier, turn: Turn, prior: Turn | undefined, slot: Point,
  reserved: Soldier | undefined, nearby: () => Soldier | undefined, clear: (p: Point) => boolean) {
  if (u.chargeArmed || u.target >= 0 || u.attackAt >= 0 || prior?.squad !== turn.squad) return;
  const r = u.stats.radius, dx = slot.x - u.x, dy = slot.y - u.y;
  const gap = Math.hypot(dx, dy);
  const vacant = turn.vacantSlot && gap > 10 * r && (turn.recovery?.idle ?? 0) >= 2;
  const foe = reserved ?? (vacant ? nearby() : undefined);
  if (!foe || foe.team === u.team || foe.hp <= 0 || foe.squad !== turn.squad) return;
  const x = foe.x - u.x, y = foe.y - u.y, distance = Math.hypot(x, y);
  if (dx * x + dy * y >= (reserved ? -.75 : -.6) * gap * distance) return;
  if (reserved) {
    // A single backwards step can legitimately clear a body. Only leave
    // the slot after repeated divergence from the same distant opponent.
    if (gap > 2 * r || distance < 12 * r || u.chargeDistance > 2 * r) return;
    const last = prior.diverging;
    if (!u.chargeDistance && last?.id !== foe.id) return;
    turn.diverging = { id: foe.id, distance };
    if (last?.id !== foe.id || last.distance > distance ||
        (last.distance === distance && !last.correcting)) return;
    turn.diverging.correcting = true;
  } else if (distance > 4 * r || Math.sin(u.heading) * x - Math.cos(u.heading) * y < .5 * distance) return;
  return probe(u, Math.atan2(x, -y), clear, true)?.point;
}
