import type { ArmyGroup, BattleState, HeroRole, StageData, TroopTypeId } from "../app/game-types";
import { balance } from "../data/balance";
import { formations, type FormationData, type FormationPosition } from "../data/formations";
import { terrains } from "../data/terrains";
import { getGroupData } from "../battle/combatant-data";

export interface FormationAnchorSnapshot {
  formationId: string;
  x: number;
  y: number;
  cohesion: number;
  transitionRemaining: number;
}

export interface HeroFormationContext extends FormationAnchorSnapshot {
  hasArmy: boolean;
  slotX: number;
  slotY: number;
}

export class PlayerFormationSystem {
  private formationId: string;
  private anchorX = balance.battleWidth / 2;
  private anchorY: number;
  private cohesion = 1;
  private transitionRemaining = 0;

  constructor(stage: StageData, formationId: string) {
    this.anchorY = stage.startingPositions.playerY;
    this.formationId = resolveFormation(formationId).id;
  }

  setFormation(formationId: string): void {
    const next = resolveFormation(formationId).id;
    if (next === this.formationId) return;
    this.formationId = next;
    this.transitionRemaining = balance.formation.formationSwitchSeconds;
  }

  update(battle: BattleState, dt: number): void {
    const groups = battle.playerGroups.filter(group => group.aliveCount > 0);
    if (groups.length === 0) return;
    const formation = resolveFormation(this.formationId);
    const terrain = terrains.find(item => item.id === battle.stage.terrainId);
    if (!terrain) return;

    this.transitionRemaining = Math.max(0, this.transitionRemaining - dt);
    this.cohesion = calculateCohesion(groups, formation, this.anchorX, this.anchorY);
    const nearestEnemy = closestGroup(this.anchorX, this.anchorY, battle.enemyGroups);
    const contacts = contactState(groups, battle.enemyGroups, terrain.rangedRangeMultiplier);
    const baseSpeed = Math.min(...groups.map(group => getGroupData(group).moveSpeed * group.moveSpeedMultiplier));
    let advanceMultiplier = 1;
    if (contacts.melee) advanceMultiplier = 0;
    else if (contacts.ranged) advanceMultiplier = balance.formation.rangedContactAdvanceMultiplier;
    if (this.cohesion < 0.72) advanceMultiplier *= balance.formation.regroupAdvanceMultiplier;
    if (this.transitionRemaining > 0) advanceMultiplier *= 0.55;

    this.anchorY -= baseSpeed * terrain.moveSpeedMultiplier * advanceMultiplier * dt;
    if (nearestEnemy) {
      const lateralTarget = clamp(
        nearestEnemy.centerX,
        balance.battleWidth / 2 - balance.formation.anchorLateralLimit,
        balance.battleWidth / 2 + balance.formation.anchorLateralLimit
      );
      const lateralT = Math.min(1, dt * balance.formation.anchorLateralFollowRate);
      this.anchorX += (lateralTarget - this.anchorX) * lateralT;
    }
    this.anchorX = clamp(this.anchorX, 100, balance.battleWidth - 100);
    this.anchorY = clamp(this.anchorY, 100, balance.battleHeight - 100);

    for (const group of groups) {
      group.formationId = formation.id;
      this.updateGroup(group, battle.enemyGroups, battle.stage, formation, dt);
    }
  }

  heroContext(role: HeroRole, hasArmy: boolean): HeroFormationContext {
    const formation = resolveFormation(this.formationId);
    const offset = formation.roleLayout.heroes[role];
    return {
      formationId: formation.id,
      x: this.anchorX,
      y: this.anchorY,
      cohesion: this.cohesion,
      transitionRemaining: this.transitionRemaining,
      hasArmy,
      slotX: this.anchorX + offset.x,
      slotY: this.anchorY + offset.y
    };
  }

  snapshot(): FormationAnchorSnapshot {
    return {
      formationId: this.formationId,
      x: this.anchorX,
      y: this.anchorY,
      cohesion: this.cohesion,
      transitionRemaining: this.transitionRemaining
    };
  }

  private updateGroup(
    group: ArmyGroup,
    enemies: ArmyGroup[],
    stage: StageData,
    formation: FormationData,
    dt: number
  ): void {
    const troop = getGroupData(group);
    const terrain = terrains.find(item => item.id === stage.terrainId);
    if (!terrain) return;
    const speed = troop.moveSpeed * terrain.moveSpeedMultiplier * group.moveSpeedMultiplier;
    if (group.routing) {
      group.engaged = false;
      return;
    }

    const offset = formation.roleLayout.troops[group.troopTypeId];
    const slotX = this.anchorX + offset.x;
    const slotY = this.anchorY + offset.y;
    let desiredX = slotX;
    let desiredY = slotY;
    const target = enemies.find(enemy => enemy.id === group.targetGroupId && enemy.aliveCount > 0);
    const ranged = troop.tags.includes("ranged");
    const rangeMultiplier = group.rangeMultiplier * (ranged ? terrain.rangedRangeMultiplier : 1);
    const attackDistance = troop.range * rangeMultiplier + 58;

    if (target) {
      const currentDistance = Math.hypot(target.centerX - group.centerX, target.centerY - group.centerY);
      group.engaged = currentDistance <= attackDistance;
      if (!ranged) {
        const slotDx = target.centerX - slotX;
        const slotDy = target.centerY - slotY;
        const slotDistance = Math.hypot(slotDx, slotDy) || 1;
        const desiredContactDistance = troop.range * rangeMultiplier + 36;
        if (slotDistance <= desiredContactDistance + balance.formation.groupEngageLeash) {
          const departure = Math.min(
            balance.formation.groupEngageLeash,
            Math.max(0, slotDistance - desiredContactDistance)
          );
          desiredX += slotDx / slotDistance * departure;
          desiredY += slotDy / slotDistance * departure;
        }
      }
    } else {
      group.engaged = false;
    }

    if (group.engaged && ranged) return;
    const distanceToSlot = Math.hypot(desiredX - group.centerX, desiredY - group.centerY);
    if (distanceToSlot <= balance.formation.slotArrivalDistance) return;
    const catchUp = distanceToSlot > balance.formation.groupCatchUpDistance ? 1.22 : 1;
    moveToward(group, desiredX, desiredY, speed * catchUp * dt);
    clampGroup(group);
  }
}

function calculateCohesion(
  groups: ArmyGroup[],
  formation: FormationData,
  anchorX: number,
  anchorY: number
): number {
  let weightedCohesion = 0;
  let total = 0;
  for (const group of groups) {
    const offset = formation.roleLayout.troops[group.troopTypeId];
    const distance = Math.hypot(anchorX + offset.x - group.centerX, anchorY + offset.y - group.centerY);
    const score = clamp(1 - distance / (balance.formation.groupCatchUpDistance * 2), 0, 1);
    weightedCohesion += score * group.aliveCount;
    total += group.aliveCount;
  }
  return total > 0 ? weightedCohesion / total : 1;
}

function contactState(
  groups: ArmyGroup[],
  enemies: ArmyGroup[],
  terrainRangeMultiplier: number
): { melee: boolean; ranged: boolean } {
  let melee = false;
  let ranged = false;
  for (const group of groups) {
    const target = enemies.find(enemy => enemy.id === group.targetGroupId && enemy.aliveCount > 0);
    if (!target) continue;
    const troop = getGroupData(group);
    const isRanged = troop.tags.includes("ranged");
    const rangeMultiplier = group.rangeMultiplier * (isRanged ? terrainRangeMultiplier : 1);
    const distance = Math.hypot(target.centerX - group.centerX, target.centerY - group.centerY);
    if (distance > troop.range * rangeMultiplier + 58) continue;
    if (isRanged) ranged = true;
    else melee = true;
  }
  return { melee, ranged };
}

function closestGroup(x: number, y: number, groups: ArmyGroup[]): ArmyGroup | null {
  let selected: ArmyGroup | null = null;
  let selectedDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    if (group.aliveCount <= 0) continue;
    const distance = Math.hypot(group.centerX - x, group.centerY - y);
    if (distance < selectedDistance) {
      selected = group;
      selectedDistance = distance;
    }
  }
  return selected;
}

function resolveFormation(formationId: string): FormationData {
  return formations.find(item => item.id === formationId) ?? formations[0];
}

function moveToward(group: ArmyGroup, x: number, y: number, maximumDistance: number): void {
  const dx = x - group.centerX;
  const dy = y - group.centerY;
  const distance = Math.hypot(dx, dy) || 1;
  const travel = Math.min(distance, maximumDistance);
  group.centerX += dx / distance * travel;
  group.centerY += dy / distance * travel;
}

function clampGroup(group: ArmyGroup): void {
  group.centerX = clamp(group.centerX, 100, balance.battleWidth - 100);
  group.centerY = clamp(group.centerY, 100, balance.battleHeight - 100);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function formationTroopOffset(formationId: string, troopTypeId: TroopTypeId): FormationPosition {
  return resolveFormation(formationId).roleLayout.troops[troopTypeId];
}
