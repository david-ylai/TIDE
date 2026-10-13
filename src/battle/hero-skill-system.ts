import type { ArmyGroup, BattleState, HeroSkillEffect, HeroSkillDefinition } from "../app/game-types";
import type { SoldierStore } from "../army/soldier-store";
import { getHeroDataForBattle } from "./hero-system";
import { applyDamageToGroup } from "./combat-resolution";
import { spawnEffect } from "./visual-object-pool";

interface SkillContext {
  battle: BattleState;
  store: SoldierStore;
  skill: HeroSkillDefinition;
}

type SkillHandler = (context: SkillContext) => number;

const skillHandlers: Record<HeroSkillEffect, SkillHandler> = {
  "frontline-guard": ({ battle, skill }) => {
    if (!battle.hero) return 0;
    battle.hero.skillEffectRemaining = skill.duration;
    spawnEffect(battle, {
      x: battle.hero.x,
      y: battle.hero.y,
      ttl: skill.duration,
      radius: skill.radius,
      kind: "warrior-rally",
      side: "player"
    });
    return 0;
  },
  "arrow-rain": context => damageCluster(context, 0.42),
  "arcane-burst": context => damageCluster(context, 0.68)
};

export function activateHeroSkill(battle: BattleState, store: SoldierStore): boolean {
  const hero = battle.hero;
  if (!hero || !hero.alive || battle.result || hero.skillCooldownRemaining > 0) return false;
  const data = getHeroDataForBattle(hero);
  const handler = skillHandlers[data.activeSkill.effect];
  const damage = handler({ battle, store, skill: data.activeSkill });
  hero.damageDealt += damage;
  hero.skillUses += 1;
  hero.skillCooldownRemaining = data.activeSkill.cooldown;
  battle.battleStatistics.damageDealt += damage;
  battle.battleStatistics.heroDamage += damage;
  battle.battleStatistics.heroSkillUses += 1;
  return true;
}

function damageCluster({ battle, store, skill }: SkillContext, splashMultiplier: number): number {
  const hero = battle.hero;
  if (!hero) return 0;
  const target = densestGroup(battle.enemyGroups);
  if (!target) return 0;
  let totalDamage = 0;
  for (const group of battle.enemyGroups) {
    if (group.aliveCount <= 0) continue;
    const distance = Math.hypot(group.centerX - target.centerX, group.centerY - target.centerY);
    if (distance > skill.radius) continue;
    const damage = skill.power * hero.skillPowerMultiplier * (group.id === target.id ? 1 : splashMultiplier);
    const deaths = applyDamageToGroup(
      group,
      store,
      damage,
      battle.seed + battle.simulationTick * 43 + group.id,
      true,
      battle.simulationTick
    );
    battle.battleStatistics.enemyDeaths += deaths;
    totalDamage += damage;
  }
  spawnEffect(battle, {
    x: target.centerX,
    y: target.centerY,
    ttl: 0.65,
    radius: skill.radius,
    kind: skill.effect === "arrow-rain" ? "arrow-rain" : "arcane-burst",
    side: "player"
  });
  return totalDamage;
}

function densestGroup(groups: ArmyGroup[]): ArmyGroup | null {
  return groups.reduce<ArmyGroup | null>((best, group) => {
    if (group.aliveCount <= 0) return best;
    return !best || group.aliveCount > best.aliveCount ? group : best;
  }, null);
}
