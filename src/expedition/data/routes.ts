import type { TerrainKind } from "../model";
export const routeRules = {
  enemyHorde: { count: 3, health: 0.3, damage: 0.3, armor: 0.7 },
  variants: [
    { id: "west", rewardModifier: 0.98, favoredKind: "spearman", x: 100 },
    { id: "center", rewardModifier: 1, favoredKind: "infantry", x: 300 },
    { id: "east", rewardModifier: 1.02, favoredKind: "archer", x: 500 },
  ],
  chapterTerrains: [
    ["plains", "forest", "highland"],
    ["swamp", "bridge", "plains"],
    ["forest", "highland", "bridge"],
  ] as TerrainKind[][],
  expectedArmy: [
    40, 60, 85, 115, 150, 190, 235, 290, 360, 440, 530, 640, 760, 900, 1050,
  ],
  enemyRatios: [
    1.5, 1.5, 1.55, 1.55, 1.5, 1.6, 1.6, 1.65, 1.65, 1.55, 1.7, 1.7, 1.75, 1.75,
    1.6,
  ],
  // Half-health casualties make consecutive outnumbered fights harder than fresh-army duels.
  enemyHealth: [0.75, 0.78, 0.8],
  enemyDamage: [0.6, 0.6, 0.6],
  enemyArmor: 0.65,
  eliteCounts: [3, 5, 8],
  eliteHealth: 1.25,
  eliteDamage: 1.1,
  rowHeight: 90,
  height: 1420,
} as const;
