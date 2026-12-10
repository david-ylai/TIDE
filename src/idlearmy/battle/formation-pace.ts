import type { FormationPacePolicy } from "../../battle-core/formation-march";
import type { FormationRegroupParameters } from "./contracts";

/** Allow a few free-moving stragglers to close up before the next engagement. */
export function createFormationRegroup(config: FormationRegroupParameters, localEngage: number): FormationPacePolicy {
  const windows = new Map<number, { end: number; ready: number }>();
  return ({ squad, living, terrain, goal, tick }) => {
    const dx = goal.x - squad.x, dy = goal.y - squad.y;
    const distance = Math.hypot(dx, dy);
    const previous = windows.get(squad.id);
    const regrouping = previous !== undefined && tick < previous.end;
    if (distance <= localEngage || living.length < 4 || (!regrouping && tick < (previous?.ready ?? 0)))
      return 1;

    const threshold = regrouping ? config.resumeLag : config.startLag;
    let trailing = 0, reachable = 0;
    for (const unit of living) {
      const slot = { x: squad.x + unit.slotX, y: squad.y + unit.slotY };
      const lag = ((slot.x - unit.x) * dx + (slot.y - unit.y) * dy) / distance;
      if (lag <= threshold) continue;
      trailing++;
      if (unit.stats.speed > 0 && unit.attackAt < 0 && !unit.recharge &&
          (unit.control?.untilTick ?? 0) <= tick && terrain.canMove(unit, slot, unit.stats.radius))
        reachable++;
    }
    if (reachable === 0 || trailing > living.length * config.maxTrailingFraction) {
      if (regrouping) windows.set(squad.id, { end: tick, ready: tick + config.restTicks });
      return 1;
    }
    if (!regrouping) {
      const end = tick + config.maxTicks;
      windows.set(squad.id, { end, ready: end + config.restTicks });
    }
    return config.marchScale;
  };
}
