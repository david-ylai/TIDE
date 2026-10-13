import type { ArmyGroup, BattleState, CampaignState, HeroBattleState, HeroData } from "../app/game-types";
import type { HeroFormationContext } from "../army/player-formation-system";
import type { SoldierStore } from "../army/soldier-store";
import { balance } from "../data/balance";
import { getHero } from "../data/heroes";
import { getGroupData } from "./combatant-data";
import { applyDamageToGroup } from "./combat-resolution";
import { spawnEffect, spawnProjectile } from "./visual-object-pool";

export function createHeroBattleState(campaign: CampaignState): HeroBattleState | null {
  const data = getHero(campaign.selectedHeroId);
  if (!data) return null;
  const maxHp = Math.round(data.hp * (1 + campaign.upgrades.heroHp * 0.22));
  return {
    heroId: data.id,
    name: data.name,
    roleType: data.roleType,
    x: balance.battleWidth / 2,
    y: 1240,
    previousX: balance.battleWidth / 2,
    previousY: 1240,
    hp: maxHp,
    maxHp,
    attack: data.attack * (1 + campaign.upgrades.heroDamage * 0.2),
    defense: data.defense,
    attackInterval: data.attackInterval,
    attackRange: data.range * (1 + campaign.upgrades.heroRange * 0.12),
    moveSpeed: data.moveSpeed,
    skillPowerMultiplier: 1 + campaign.upgrades.heroSkill * 0.18,
    attackCooldown: 0,
    skillCooldownRemaining: 0,
    skillEffectRemaining: 0,
    targetGroupId: null,
    alive: true,
    downedAtTick: null,
    damageDealt: 0,
    damageTaken: 0,
    skillUses: 0,
    actionPhase: 0,
    actionStartTick: 0,
    actionImpactTick: 0,
    actionEndTick: 0,
    actionTargetGroupId: null,
    actionResolved: true,
    actionProjectileTriggered: false
  };
}

export function applyHeroPassive(heroId: string | null, groups: ArmyGroup[]): void {
  const data = getHero(heroId);
  if (!data) return;
  for (const group of groups) {
    if (data.passive.targetTroops !== "all" && !data.passive.targetTroops.includes(group.troopTypeId)) continue;
    group.damageMultiplier *= data.passive.damageMultiplier;
    group.damageTakenMultiplier *= data.passive.damageTakenMultiplier;
    group.rangeMultiplier *= data.passive.rangeMultiplier;
    group.attackIntervalMultiplier *= data.passive.attackIntervalMultiplier;
  }
}

export function updateHero(
  battle: BattleState,
  store: SoldierStore,
  dt: number,
  formation?: HeroFormationContext
): void {
  const hero = battle.hero;
  if (!hero) return;
  hero.skillCooldownRemaining = Math.max(0, hero.skillCooldownRemaining - dt);
  hero.skillEffectRemaining = Math.max(0, hero.skillEffectRemaining - dt);
  for (const group of battle.playerGroups) {
    group.skillDamageTakenMultiplier = hero.skillEffectRemaining > 0 ? 0.55 : 1;
  }
  if (!hero.alive) return;

  hero.previousX = hero.x;
  hero.previousY = hero.y;
  hero.attackCooldown = Math.max(0, hero.attackCooldown - dt);
  updateHeroAttackTimeline(battle, store, hero);
  const followsArmy = Boolean(formation?.hasArmy);
  const slotDistance = formation
    ? Math.hypot(formation.slotX - hero.x, formation.slotY - hero.y)
    : 0;
  const mustReturn = followsArmy && slotDistance > balance.formation.heroHardReturnDistance;
  const target = followsArmy && formation
    ? selectFormationTarget(hero, formation, battle.enemyGroups, mustReturn)
    : closestLivingGroup(hero.x, hero.y, battle.enemyGroups);
  hero.targetGroupId = target?.id ?? null;
  const attacking = battle.simulationTick <= hero.actionEndTick && !hero.actionResolved;

  if (followsArmy && formation) {
    let movementX = formation.slotX;
    let movementY = formation.slotY;
    if (hero.roleType === "melee" && target && !mustReturn) {
      const dx = target.centerX - formation.slotX;
      const dy = target.centerY - formation.slotY;
      const distance = Math.hypot(dx, dy) || 1;
      const desiredDistance = hero.attackRange * 0.85;
      const departure = Math.min(
        balance.formation.heroMeleeEngageLeash,
        Math.max(0, distance - desiredDistance)
      );
      movementX += dx / distance * departure;
      movementY += dy / distance * departure;
    }
    if (!attacking) moveHeroToward(hero, movementX, movementY, dt);
  }

  if (target) {
    let distance = Math.hypot(target.centerX - hero.x, target.centerY - hero.y) || 1;
    if (!followsArmy && distance > hero.attackRange * 0.78 && !attacking) {
      const desiredDistance = hero.roleType === "melee" ? hero.attackRange * 0.85 : hero.attackRange * 0.78;
      moveHeroToward(hero, target.centerX, target.centerY, dt, desiredDistance);
      distance = Math.hypot(target.centerX - hero.x, target.centerY - hero.y) || 1;
    }
    if (distance <= hero.attackRange && hero.attackCooldown <= 0 && battle.simulationTick >= hero.actionEndTick) {
      hero.attackCooldown = hero.attackInterval;
      const start = battle.simulationTick;
      const releaseDelay = hero.roleType === "melee" ? 0 : hero.roleType === "ranged" ? 17 : 10;
      const flight = hero.roleType === "melee" ? 0 : hero.roleType === "ranged" ? 7 : 5;
      hero.actionStartTick = start;
      hero.actionImpactTick = start + (hero.roleType === "melee" ? 8 : releaseDelay + flight);
      hero.actionEndTick = Math.max(hero.actionImpactTick + 2, start + (hero.roleType === "melee" ? 18 : 26));
      hero.actionTargetGroupId = target.id;
      hero.actionResolved = false;
      hero.actionProjectileTriggered = hero.roleType === "melee";
      hero.actionPhase = 0;
    }
  }
  applyIncomingPressure(battle, hero, dt);
}

export function getHeroDataForBattle(hero: HeroBattleState): HeroData {
  const data = getHero(hero.heroId);
  if (!data) throw new Error(`找不到英雄資料：${hero.heroId}`);
  return data;
}

function closestLivingGroup(x: number, y: number, groups: ArmyGroup[]): ArmyGroup | null {
  let closest: ArmyGroup | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    if (group.aliveCount <= 0) continue;
    const distance = Math.hypot(group.centerX - x, group.centerY - y);
    if (distance < closestDistance) {
      closest = group;
      closestDistance = distance;
    }
  }
  return closest;
}

function selectFormationTarget(
  hero: HeroBattleState,
  formation: HeroFormationContext,
  groups: ArmyGroup[],
  mustReturn: boolean
): ArmyGroup | null {
  if (mustReturn) return null;
  if (hero.roleType !== "melee") {
    return closestLivingGroupWithin(hero.x, hero.y, groups, hero.attackRange);
  }
  return closestLivingGroupWithin(
    formation.slotX,
    formation.slotY,
    groups,
    hero.attackRange + balance.formation.heroMeleeEngageLeash
  );
}

function closestLivingGroupWithin(
  x: number,
  y: number,
  groups: ArmyGroup[],
  maximumDistance: number
): ArmyGroup | null {
  const closest = closestLivingGroup(x, y, groups);
  if (!closest) return null;
  return Math.hypot(closest.centerX - x, closest.centerY - y) <= maximumDistance ? closest : null;
}

function moveHeroToward(
  hero: HeroBattleState,
  targetX: number,
  targetY: number,
  dt: number,
  desiredDistance = 0
): void {
  const dx = targetX - hero.x;
  const dy = targetY - hero.y;
  const distance = Math.hypot(dx, dy) || 1;
  if (distance <= desiredDistance + balance.formation.slotArrivalDistance) return;
  const travel = Math.min(distance - desiredDistance, hero.moveSpeed * dt);
  hero.x += dx / distance * travel;
  hero.y += dy / distance * travel;
  hero.x = Math.max(80, Math.min(balance.battleWidth - 80, hero.x));
  hero.y = Math.max(80, Math.min(balance.battleHeight - 80, hero.y));
}

function applyIncomingPressure(battle: BattleState, hero: HeroBattleState, dt: number): void {
  let incoming = 0;
  for (const group of battle.enemyGroups) {
    if (group.aliveCount <= 0) continue;
    const data = getGroupData(group);
    const distance = Math.hypot(group.centerX - hero.x, group.centerY - hero.y);
    if (distance > data.range + 84) continue;
    const attackers = Math.min(12, group.aliveCount);
    incoming += (attackers * data.attack * balance.heroIncomingDamageScale * dt) / data.attackInterval;
  }
  const damage = Math.max(0, incoming - hero.defense * 0.06 * dt);
  if (damage <= 0) return;
  hero.hp = Math.max(0, hero.hp - damage);
  hero.damageTaken += damage;
  if (hero.hp <= 0) {
    hero.alive = false;
    hero.downedAtTick = battle.simulationTick;
    battle.battleStatistics.heroDown = true;
    spawnEffect(battle, { x: hero.x, y: hero.y, ttl: 0.8, radius: 36, kind: "death" });
  }
}

function updateHeroAttackTimeline(battle: BattleState, store: SoldierStore, hero: HeroBattleState): void {
  if (battle.simulationTick < hero.actionStartTick || battle.simulationTick > hero.actionEndTick) {
    hero.actionPhase = 0;
    return;
  }
  hero.actionPhase = Math.max(0, Math.min(1,
    (battle.simulationTick - hero.actionStartTick) / Math.max(1, hero.actionEndTick - hero.actionStartTick)
  ));
  const target = battle.enemyGroups.find(group => group.id === hero.actionTargetGroupId && group.aliveCount > 0);
  if (!target) {
    hero.actionResolved = true;
    return;
  }
  const releaseTick = hero.roleType === "ranged"
    ? hero.actionImpactTick - 7
    : hero.roleType === "mage" ? hero.actionImpactTick - 5 : hero.actionImpactTick;
  if (hero.roleType !== "melee" && !hero.actionProjectileTriggered && battle.simulationTick >= releaseTick) {
    hero.actionProjectileTriggered = true;
    spawnProjectile(battle, {
      x: hero.x,
      y: hero.y - 10,
      targetX: target.centerX,
      targetY: target.centerY,
      ttl: Math.max(1 / balance.simulationHz, (hero.actionImpactTick - releaseTick) / balance.simulationHz),
      side: "player",
      kind: hero.roleType === "mage" ? "arcane" : "arrow",
      arcHeight: hero.roleType === "ranged" ? 58 : 28,
      attackEventId: -1
    });
  }
  if (hero.actionResolved || battle.simulationTick < hero.actionImpactTick) return;
  hero.actionResolved = true;
  const deaths = applyDamageToGroup(
    target,
    store,
    hero.attack,
    battle.seed + battle.simulationTick * 31 + target.id,
    false,
    battle.simulationTick
  );
  hero.damageDealt += hero.attack;
  battle.battleStatistics.damageDealt += hero.attack;
  battle.battleStatistics.heroDamage += hero.attack;
  battle.battleStatistics.enemyDeaths += deaths;
  spawnEffect(battle, { x: target.centerX, y: target.centerY, ttl: 0.18, kind: "hero-hit" });
}
