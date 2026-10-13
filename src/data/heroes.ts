import type { HeroData } from "../app/game-types";

export const heroes: HeroData[] = [
  {
    id: "warrior",
    name: "戰士",
    description: "高耐久的前線英雄，能保護軍團並穩住戰線。",
    role: "近戰 / 坦度 / 前線守護",
    roleType: "melee",
    hp: 260,
    attack: 55,
    defense: 8,
    attackInterval: 1,
    range: 54,
    moveSpeed: 44,
    passive: {
      description: "刀兵與槍盾兵受到的傷害降低 10%。",
      targetTroops: ["swordsman", "phalanx"],
      damageMultiplier: 1,
      damageTakenMultiplier: 0.9,
      rangeMultiplier: 1,
      attackIntervalMultiplier: 1
    },
    activeSkill: {
      id: "shield-rally",
      name: "前線號令",
      effect: "frontline-guard",
      cooldown: 18,
      power: 0,
      duration: 6,
      radius: 260,
      description: "短時間降低我方前線受到的傷害。"
    }
  },
  {
    id: "archer",
    name: "弓箭手",
    description: "遠距離英雄，擅長增援後排並削弱密集敵軍。",
    role: "遠程 / 箭雨 / 射程支援",
    roleType: "ranged",
    hp: 180,
    attack: 48,
    defense: 3,
    attackInterval: 0.95,
    range: 240,
    moveSpeed: 44,
    passive: {
      description: "我方弓箭手射程提高且攻擊間隔縮短。",
      targetTroops: ["archer"],
      damageMultiplier: 1,
      damageTakenMultiplier: 1,
      rangeMultiplier: 1.08,
      attackIntervalMultiplier: 0.9
    },
    activeSkill: {
      id: "arrow-rain",
      name: "箭雨",
      effect: "arrow-rain",
      cooldown: 20,
      power: 550,
      duration: 0,
      radius: 280,
      description: "對敵軍密集區造成大範圍傷害。"
    }
  },
  {
    id: "mage",
    name: "法師",
    description: "範圍法術英雄，擅長清理密集敵軍。",
    role: "法術 / 範圍傷害 / 控場",
    roleType: "mage",
    hp: 160,
    attack: 62,
    defense: 2,
    attackInterval: 1.35,
    range: 205,
    moveSpeed: 40,
    passive: {
      description: "全軍造成的傷害提高 5%。",
      targetTroops: "all",
      damageMultiplier: 1.05,
      damageTakenMultiplier: 1,
      rangeMultiplier: 1,
      attackIntervalMultiplier: 1
    },
    activeSkill: {
      id: "arcane-burst",
      name: "奧術爆裂",
      effect: "arcane-burst",
      cooldown: 22,
      power: 800,
      duration: 0,
      radius: 260,
      description: "引爆敵軍密集區，造成範圍法術傷害。"
    }
  }
];

export function getHero(heroId: string | null): HeroData | null {
  if (!heroId) return null;
  return heroes.find(hero => hero.id === heroId) ?? null;
}
