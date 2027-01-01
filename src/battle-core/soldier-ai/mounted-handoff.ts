import type { Point, Soldier } from "../domain";
import { probe } from "./pursuit-recovery";

type Turn = NonNullable<Soldier["mountedTurn"]>;

// Keep the reservation. Only the immediate approach can be replaced, and
// only while the same distant opponent is still alive and outside melee.
export function approachHandoff(u: Soldier, turn: Turn, prior: Turn | undefined, slot: Point,
  foe: Soldier | undefined, blocked: boolean, clear: (p: Point) => boolean): Point | undefined {
  if (u.target >= 0 || u.attackAt >= 0 || u.chargeArmed) return;
  const r = u.stats.radius, aim = Math.atan2(slot.x - u.x, u.y - slot.y);
  const previous = prior?.squad === turn.squad ? prior.approach : undefined;
  if (foe && foe.hp > 0 && foe.team !== u.team && foe.squad !== turn.squad) {
    // A new front has been assigned but a nearby slot still refers to
    // another formation. Do not interfere with normal same-front routing.
    const match = previous?.id === foe.id;
    const flip = match && u.chargeDistance === 0 && Math.cos(aim - previous.aim) < -.8 &&
      Math.cos(aim - u.heading) < -.8;
    const left = flip ? 6 : match ? Math.max(0, previous.left - 1) : 0;
    turn.approach = { id: foe.id, aim, left };
    if (!left || Math.hypot(foe.x - u.x, foe.y - u.y) < 8 * r) return;
    return probe(u, Math.atan2(foe.x - u.x, u.y - foe.y), clear, true)?.point;
  }
  // Preserve an existing run-up on the first body stop. From rest,
  // require sustained obstruction before leaving an unclaimed slot.
  const stalled = u.chargeDistance > 0 || (turn.recovery?.idle ?? 0) >= 2;
  if (!foe && turn.vacantSlot && stalled && blocked && prior?.vacantSlot && prior.squad === turn.squad &&
      Math.cos(aim - u.heading) < -.25 && Math.cos(aim - turn.bearing) < .6)
    return probe(u, turn.bearing, clear, false)?.point;
}

// After a body stop breaks a charged run, look ahead once before taking a
// lateral waypoint. No run-up distance, damage or turn credit is granted.
export function resumeRun(u: Soldier, bearing: number, aim: number, clear: (p: Point) => boolean) {
  if (!u.chargeGoal || u.chargeArmed || u.target >= 0 || u.attackAt >= 0 ||
      Math.hypot(u.chargeGoal.x - u.x, u.chargeGoal.y - u.y) < 27 * u.stats.radius ||
      Math.cos(aim - bearing) > .25) return;
  return probe(u, bearing, clear, true)?.angle;
}
