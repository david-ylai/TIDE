import type { HeroRole, TroopTypeId } from "../app/game-types";

export interface FormationPosition {
  x: number;
  y: number;
}

export interface FormationRoleLayout {
  troops: Record<TroopTypeId, FormationPosition>;
  heroes: Record<HeroRole, FormationPosition>;
}

export interface FormationData {
  id: string;
  name: string;
  description: string;
  widthMultiplier: number;
  depthSpacing: number;
  frontageBonus: number;
  rangedProtection: number;
  roleLayout: FormationRoleLayout;
}

export const formations: FormationData[] = [
  {
    id: "standard",
    name: "標準陣型",
    description: "盾兵居中，刀兵兩側，弓兵後排。",
    widthMultiplier: 0.58,
    depthSpacing: 13,
    frontageBonus: 1,
    rangedProtection: 1,
    roleLayout: roleLayout(
      { swordsman: [0, -34], phalanx: [0, -112], archer: [0, 112] },
      { melee: [0, -68], ranged: [0, 132], mage: [28, 142] }
    )
  },
  {
    id: "shieldwall",
    name: "盾牆陣型",
    description: "前排集中防守，適合狹道與首領。",
    widthMultiplier: 0.46,
    depthSpacing: 11,
    frontageBonus: 0.85,
    rangedProtection: 1.18,
    roleLayout: roleLayout(
      { swordsman: [0, 4], phalanx: [0, -108], archer: [0, 132] },
      { melee: [38, -42], ranged: [0, 148], mage: [0, 158] }
    )
  },
  {
    id: "protect",
    name: "弓兵保護陣型",
    description: "刀兵側翼保護，弓兵集中輸出。",
    widthMultiplier: 0.62,
    depthSpacing: 14,
    frontageBonus: 0.95,
    rangedProtection: 1.3,
    roleLayout: roleLayout(
      { swordsman: [0, -24], phalanx: [0, -104], archer: [0, 126] },
      { melee: [0, 18], ranged: [0, 146], mage: [26, 154] }
    )
  },
  {
    id: "wide",
    name: "寬陣型",
    description: "開闊地最大化接敵面。",
    widthMultiplier: 0.72,
    depthSpacing: 14,
    frontageBonus: 1.15,
    rangedProtection: 0.92,
    roleLayout: roleLayout(
      { swordsman: [0, -36], phalanx: [0, -116], archer: [0, 108] },
      { melee: [0, -72], ranged: [0, 128], mage: [34, 138] }
    )
  }
];

type PositionTuple = [number, number];

function roleLayout(
  troops: Record<TroopTypeId, PositionTuple>,
  heroes: Record<HeroRole, PositionTuple>
): FormationRoleLayout {
  return {
    troops: {
      swordsman: position(troops.swordsman),
      phalanx: position(troops.phalanx),
      archer: position(troops.archer)
    },
    heroes: {
      melee: position(heroes.melee),
      ranged: position(heroes.ranged),
      mage: position(heroes.mage)
    }
  };
}

function position([x, y]: PositionTuple): FormationPosition {
  return { x, y };
}
