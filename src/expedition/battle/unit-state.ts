import type { Soldier, SoldierState } from "../model";
import { unitStateTransitions } from "../data/unit-state-rules";
import { tickAtTime } from "./timing";

export function soldierState(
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
export function canTransitionSoldierState(
  from: SoldierState,
  to: SoldierState,
): boolean {
  return from === to || unitStateTransitions[from].includes(to);
}
