import type { Deployment, FormationId, TerrainKind } from "../model";

export const showcaseBudget = 1000;
export const showcaseLoadouts = {
  line: {
    name: "堅守軍",
    units: [
      { kind: "infantry", count: 80 },
      { kind: "spearman", count: 16 },
      { kind: "archer", count: 20 },
    ],
  },
  flank: {
    name: "突擊軍",
    units: [
      { kind: "infantry", count: 44 },
      { kind: "spearman", count: 16 },
      { kind: "archer", count: 20 },
      { kind: "cavalry", count: 16 },
    ],
  },
  pike: {
    name: "拒騎軍",
    units: [
      { kind: "spearman", count: 80 },
      { kind: "archer", count: 20 },
    ],
  },
} satisfies Record<string, { name: string; units: Deployment[] }>;
export type ShowcaseLoadout = keyof typeof showcaseLoadouts;
export const showcaseScenes = {
  A: {
    name: "正面消耗",
    question: "前線承傷、後排輸出與英雄破口。",
    terrain: "plains",
    formation: "standard",
    enemies: [
      { kind: "infantry", count: 64 },
      { kind: "archer", count: 24 },
    ],
  },
  B: {
    name: "側翼衝擊",
    question: "騎兵切入真實移動的弓兵後排。",
    terrain: "plains",
    formation: "standard",
    enemies: [
      { kind: "infantry", count: 64 },
      { kind: "archer", count: 32 },
    ],
  },
  C: {
    name: "窄橋拒騎",
    question: "長槍正面攔截，箭雨支援窄口。",
    terrain: "bridge",
    formation: "archerGuard",
    enemies: [
      { kind: "cavalry", count: 16 },
      { kind: "infantry", count: 16 },
      { kind: "archer", count: 24 },
    ],
  },
} satisfies Record<
  string,
  {
    name: string;
    question: string;
    terrain: TerrainKind;
    formation: FormationId;
    enemies: Deployment[];
  }
>;
