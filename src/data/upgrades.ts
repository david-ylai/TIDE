export interface UpgradeData {
  id: string;
  name: string;
  target: "swordsman" | "phalanx" | "archer" | "hero";
  stat: "damage" | "hp" | "range" | "rate" | "block" | "skill";
  xpCost: number;
  value: number;
  description: string;
}

export const upgrades: UpgradeData[] = [
  { id: "swordDamage", name: "刀兵訓練", target: "swordsman", stat: "damage", xpCost: 34, value: 0.2, description: "刀兵傷害 +20%" },
  { id: "swordHp", name: "刀兵體魄", target: "swordsman", stat: "hp", xpCost: 32, value: 0.22, description: "刀兵血量 +22%" },
  { id: "phalanxHp", name: "盾兵裝甲", target: "phalanx", stat: "hp", xpCost: 42, value: 0.24, description: "槍盾兵血量 +24%" },
  { id: "phalanxBlock", name: "盾牆訓練", target: "phalanx", stat: "block", xpCost: 45, value: 0.08, description: "槍盾兵受到傷害 -8%" },
  { id: "archerRange", name: "弓兵瞄準", target: "archer", stat: "range", xpCost: 38, value: 0.16, description: "弓箭手射程 +16%" },
  { id: "archerRate", name: "弓兵速射", target: "archer", stat: "rate", xpCost: 40, value: 0.14, description: "弓箭手攻速 +14%" },
  { id: "heroHp", name: "英雄血量", target: "hero", stat: "hp", xpCost: 45, value: 0.22, description: "英雄血量 +22%" },
  { id: "heroDamage", name: "英雄傷害", target: "hero", stat: "damage", xpCost: 48, value: 0.2, description: "英雄傷害 +20%" },
  { id: "heroRange", name: "英雄攻擊範圍", target: "hero", stat: "range", xpCost: 42, value: 0.12, description: "英雄攻擊範圍 +12%" },
  { id: "heroSkill", name: "英雄技能強化", target: "hero", stat: "skill", xpCost: 55, value: 0.18, description: "英雄主動技能效果提高" }
];
