import type { ArmyGroup, StageData } from "../app/game-types";
import type { AttackDamagePayload } from "../animation/animation-types";
import type { SoldierStore } from "../army/soldier-store";
import { selectCasualties } from "../army/casualty-selector";
import { formations } from "../data/formations";
import { terrains } from "../data/terrains";
import { balance } from "../data/balance";
import { getGroupData } from "./combatant-data";

export interface CombatResolution {
  deaths: number;
  damage: number;
  ranged: boolean;
  casualtyIds: number[];
  hitSoldierIds: number[];
}

export interface PreparedCombatAttack {
  payload: AttackDamagePayload;
  ranged: boolean;
}

export interface DamageApplication {
  deaths: number;
  casualtyIds: number[];
  hitSoldierIds: number[];
}

const noCombat: CombatResolution = {
  deaths: 0,
  damage: 0,
  ranged: false,
  casualtyIds: [],
  hitSoldierIds: []
};

export function tickAttackCooldown(attacker: ArmyGroup, dt: number): void {
  attacker.attackCooldown = Math.max(0, attacker.attackCooldown - dt);
}

export function prepareCombatAttack(
  attacker: ArmyGroup,
  defender: ArmyGroup,
  stage: StageData,
  seed: number
): PreparedCombatAttack | null {
  if (attacker.aliveCount <= 0 || defender.aliveCount <= 0 || attacker.routing || attacker.attackCooldown > 0) return null;
  const attackerData = getGroupData(attacker);
  const terrain = terrains.find(item => item.id === stage.terrainId);
  const formation = formations.find(item => item.id === attacker.formationId) ?? formations[0];
  if (!terrain) return null;
  const distance = Math.hypot(defender.centerX - attacker.centerX, defender.centerY - attacker.centerY);
  const ranged = attackerData.tags.includes("ranged");
  const rangeMultiplier = attacker.rangeMultiplier * (ranged ? terrain.rangedRangeMultiplier : 1);
  if (distance > attackerData.range * rangeMultiplier + 58) return null;

  attacker.attackCooldown = attackerData.attackInterval * attacker.attackIntervalMultiplier;
  const frontage = Math.min(
    1,
    (90 * terrain.frontageMultiplier * formation.frontageBonus) /
      Math.max(1, attacker.aliveCount * attackerData.frontage * 0.18)
  );
  const damage = Math.max(
    0,
    attacker.aliveCount * attackerData.attack * frontage * attacker.morale * attacker.damageMultiplier
  );
  return { payload: { damage, seed, ranged }, ranged };
}

export function resolveCombat(
  attacker: ArmyGroup,
  defender: ArmyGroup,
  store: SoldierStore,
  stage: StageData,
  dt: number,
  seed: number
): CombatResolution {
  if (attacker.aliveCount <= 0 || defender.aliveCount <= 0 || attacker.routing) return noCombat;
  tickAttackCooldown(attacker, dt);
  const prepared = prepareCombatAttack(attacker, defender, stage, seed);
  if (!prepared) return noCombat;
  const application = applyDamageToGroupDetailed(defender, store, prepared.payload.damage, seed, false, 0);
  return {
    deaths: application.deaths,
    damage: prepared.payload.damage,
    ranged: prepared.ranged,
    casualtyIds: application.casualtyIds,
    hitSoldierIds: application.hitSoldierIds
  };
}

export function applyDamageToGroup(
  defender: ArmyGroup,
  store: SoldierStore,
  damage: number,
  seed: number,
  isSkill: boolean,
  currentTick = 0
): number {
  return applyDamageToGroupDetailed(defender, store, damage, seed, isSkill, currentTick).deaths;
}

export function applyDamageToGroupDetailed(
  defender: ArmyGroup,
  store: SoldierStore,
  damage: number,
  seed: number,
  isSkill: boolean,
  currentTick: number
): DamageApplication {
  if (defender.aliveCount <= 0 || damage <= 0) return { deaths: 0, casualtyIds: [], hitSoldierIds: [] };
  const defenderData = getGroupData(defender);
  const mitigation = Math.max(0.25, 1 - defenderData.defense * 0.045);
  const multiplier = defender.damageTakenMultiplier * (isSkill ? defender.skillDamageTakenMultiplier : 1);
  const effectiveDamage = damage * mitigation * multiplier;
  defender.casualtyAccumulator += effectiveDamage / Math.max(1, defenderData.baseHp * balance.casualtyHealthScale);
  const requestedDeaths = Math.min(defender.aliveCount, Math.floor(defender.casualtyAccumulator));
  if (requestedDeaths <= 0) {
    const hitId = selectHitTarget(defender, store);
    const hitSoldierIds = hitId === null ? [] : [hitId];
    if (hitId !== null) store.markHit(hitId, currentTick);
    return { deaths: 0, casualtyIds: [], hitSoldierIds };
  }
  defender.casualtyAccumulator -= requestedDeaths;
  const killed = selectCasualties(defender, store, requestedDeaths, seed);
  store.markBatchDead(killed, currentTick);
  defender.aliveCount -= killed.length;
  return { deaths: killed.length, casualtyIds: killed, hitSoldierIds: killed };
}

export function resolvePreparedCombatImpact(
  defender: ArmyGroup,
  store: SoldierStore,
  payload: AttackDamagePayload,
  currentTick: number
): CombatResolution {
  const application = applyDamageToGroupDetailed(
    defender,
    store,
    payload.damage,
    payload.seed,
    false,
    currentTick
  );
  return {
    deaths: application.deaths,
    damage: payload.damage,
    ranged: payload.ranged,
    casualtyIds: application.casualtyIds,
    hitSoldierIds: application.hitSoldierIds
  };
}

function selectHitTarget(group: ArmyGroup, store: SoldierStore): number | null {
  let selected: number | null = null;
  let frontY = group.side === "player" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  for (let id = 0; id < store.createdCount; id += 1) {
    if (!store.aliveFlags[id] || store.groupIds[id] !== group.id) continue;
    const y = store.positionsY[id];
    const ahead = group.side === "player" ? y < frontY : y > frontY;
    if (ahead) {
      selected = id;
      frontY = y;
    }
  }
  return selected;
}
