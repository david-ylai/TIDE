import type { ArmyGroup, Side, TroopTypeId } from "../app/game-types";

export function createArmyGroup(id: number, side: Side, troopTypeId: TroopTypeId, count: number, centerX: number, centerY: number, formationId: string): ArmyGroup {
  return {
    id,
    side,
    troopTypeId,
    openingCount: count,
    totalCount: count,
    aliveCount: count,
    centerX,
    centerY,
    targetGroupId: null,
    morale: 1,
    attackCooldown: 0,
    casualtyAccumulator: 0,
    formationId,
    engaged: false,
    damageMultiplier: 1,
    damageTakenMultiplier: 1,
    skillDamageTakenMultiplier: 1,
    rangeMultiplier: 1,
    attackIntervalMultiplier: 1,
    moveSpeedMultiplier: 1
  };
}
