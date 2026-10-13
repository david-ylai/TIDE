import type { UnitAnimationState } from "../rendering/unit-visual-definition";
import { SoldierActionState, isAttackActionState } from "./animation-types";

export function resolveUnitVisualState(
  actionState: number,
  moving: boolean,
  dying: boolean
): UnitAnimationState {
  if (dying || actionState === SoldierActionState.Dying) return "death";
  if (actionState === SoldierActionState.Hit) return "hit";
  if (isAttackActionState(actionState)) return "attack";
  if (actionState === SoldierActionState.Marching || actionState === SoldierActionState.Routed || moving) return "walk";
  return "idle";
}

export function usesActionTimeline(actionState: number): boolean {
  return actionState === SoldierActionState.Hit ||
    actionState === SoldierActionState.Dying ||
    isAttackActionState(actionState);
}

