import type { Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";

// Presentation only. The simulation's turn-limited heading is the actual
// interception axis. A brace object also exists while walking and resetting.
export function spearHeading(u: Soldier, store: Pick<SoldierStore, "get">, tick: number, impact?: number): number {
  if (u.hp <= 0 || u.preparingPike || (u.control?.untilTick ?? 0) > tick) return u.heading;
  if (impact !== undefined && !u.moving) return impact;
  const striking = u.attackAt >= 0;
  if (!striking && !u.moving) return u.heading;
  const target = store.get(striking ? u.attackTarget : u.target);
  const live = target && target.hp > 0 && target.team !== u.team;
  const tx = live ? target.x - u.x : 0, ty = live ? target.y - u.y : 0;
  const gap = Math.hypot(tx, ty);
  if (striking) return gap > 0 ? Math.atan2(tx, -ty) : u.heading;

  // Use resolved travel after collision. Never treat a backwards push
  // as a voluntary reversal. Either axis alone is a valid marching step.
  let x = u.x - u.prevX, y = u.y - u.prevY;
  const intent = u.intendedTravel;
  if (intent && x * intent.x + y * intent.y <= 0) ({ x, y } = intent);
  const step = Math.hypot(x, y);
  if (!step) return u.heading;
  // At most one step before contact, lead a frontal target by up to 45°.
  if (live && gap > 0 && gap <= u.stats.range + target.stats.radius + step &&
      x * tx + y * ty >= Math.SQRT1_2 * step * gap) return Math.atan2(tx, -ty);
  return Math.atan2(x, -y);
}
