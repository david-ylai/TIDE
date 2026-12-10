import type { Soldier, SoldierState } from "./domain";
import type { createTiming } from "./timing";
import type { BattleRules } from "./rules";

export function createUnitState(
  rules: BattleRules,
  timing: ReturnType<typeof createTiming>,
) {
  const { unitTransitions: unitStateTransitions } = rules;
  const { tickAtTime } = timing;

  function soldierState(
    unit: Pick<
      Soldier,
      "hp" | "attackAt" | "cooldown" | "movementIntent" | "control" | "castUntil"
    >,
    time: number,
  ): SoldierState {
    if (unit.hp <= 0) return "dead";
    if (tickAtTime(time) < (unit.control?.untilTick ?? 0)) return "recovering";
    if (unit.attackAt >= 0 || time < (unit.castUntil ?? 0)) return "windingUp";
    if (time < unit.cooldown) return "recovering";
    return unit.movementIntent;
  }
  function canTransitionSoldierState(
    from: SoldierState,
    to: SoldierState,
  ): boolean {
    return from === to || unitStateTransitions[from].includes(to);
  }

  return { soldierState, canTransitionSoldierState };
}
