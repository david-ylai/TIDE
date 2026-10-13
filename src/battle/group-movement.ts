import type { ArmyGroup } from "../app/game-types";
import { terrains } from "../data/terrains";
import type { StageData } from "../app/game-types";
import { getGroupData } from "./combatant-data";
import { balance } from "../data/balance";

export function updateGroupMovement(group: ArmyGroup, foes: ArmyGroup[], stage: StageData, dt: number): void {
  if (group.aliveCount <= 0) return;
  const troop = getGroupData(group);
  const terrain = terrains.find(item => item.id === stage.terrainId);
  if (!terrain) return;
  const target = foes.find(foe => foe.id === group.targetGroupId && foe.aliveCount > 0);
  const direction = group.side === "player" ? -1 : 1;
  const speed = troop.moveSpeed * terrain.moveSpeedMultiplier * group.moveSpeedMultiplier;
  if (group.routing) {
    group.engaged = false;
    return;
  }
  if (!target) {
    group.centerY += direction * speed * dt;
    clampToBattlefield(group);
    return;
  }
  const dx = target.centerX - group.centerX;
  const dy = target.centerY - group.centerY;
  const distance = Math.hypot(dx, dy) || 1;
  const desiredDistance = troop.range * group.rangeMultiplier + 36;
  group.engaged = distance <= desiredDistance;
  if (!group.engaged) {
    group.centerX += (dx / distance) * speed * dt;
    group.centerY += (dy / distance) * speed * dt;
    clampToBattlefield(group);
  }
}

export function updateGroupMovementTowardPoint(
  group: ArmyGroup,
  targetX: number,
  targetY: number,
  stage: StageData,
  dt: number,
  desiredDistance = 42
): void {
  if (group.aliveCount <= 0) return;
  const troop = getGroupData(group);
  const terrain = terrains.find(item => item.id === stage.terrainId);
  if (!terrain) return;
  const dx = targetX - group.centerX;
  const dy = targetY - group.centerY;
  const distance = Math.hypot(dx, dy) || 1;
  group.engaged = distance <= desiredDistance;
  if (group.engaged) return;
  const speed = troop.moveSpeed * terrain.moveSpeedMultiplier * group.moveSpeedMultiplier;
  group.centerX += (dx / distance) * speed * dt;
  group.centerY += (dy / distance) * speed * dt;
  clampToBattlefield(group);
}

function clampToBattlefield(group: ArmyGroup): void {
  group.centerX = Math.max(100, Math.min(balance.battleWidth - 100, group.centerX));
  group.centerY = Math.max(100, Math.min(balance.battleHeight - 100, group.centerY));
}
