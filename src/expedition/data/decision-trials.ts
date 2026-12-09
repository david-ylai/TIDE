import type { Deployment, TerrainKind } from "../model";

export const decisionTrialRules = {
  initialGold: 360,
  defaultSeed: 310031,
  storagePrefix: "tidefront.decision-trial.v1.",
  tacticalIds: ["shield-cover", "steady-pike", "rider-reform"],
  genericIds: ["field-armor", "reserves", "skill-drill"],
  routeNodes: ["1:west", "1:east"],
} as const;
export interface DecisionScene {
  name: string;
  terrain: TerrainKind;
  enemies: Deployment[];
  threat: string;
  limit: string;
  hint: string;
}
export const decisionScenes: DecisionScene[] = [
  {
    name: "正面交鋒",
    terrain: "plains",
    enemies: [
      { kind: "infantry", count: 64 },
      { kind: "archer", count: 24 },
    ],
    threat: "左側盾劍主力，右翼弓兵",
    limit: "平原可從兩側展開",
    hint: "補足前排承傷；後排弓兵需要有人掩護。",
  },
  {
    name: "弓陣側翼",
    terrain: "plains",
    enemies: [
      { kind: "cavalry", count: 16 },
      { kind: "infantry", count: 32 },
      { kind: "archer", count: 32 },
    ],
    threat: "左側騎兵突進，右翼弓兵密集",
    limit: "開闊側翼可供騎兵繞後",
    hint: "右翼騎兵可繞過前線，追擊弓兵。",
  },
  {
    name: "窄橋拒騎",
    terrain: "bridge",
    enemies: [
      { kind: "spearman", count: 24 },
      { kind: "cavalry", count: 64 },
      { kind: "archer", count: 24 },
    ],
    threat: "中央橋口接戰，長槍與騎兵主力、弓兵支援",
    limit: "橋岸不可通行，無法從兩側繞過",
    hint: "長槍放前排左側，弓兵在後方支援窄口。",
  },
];
export const decisionForestRoute: DecisionScene = {
  name: "林緣守線",
  terrain: "forest",
  enemies: [
    { kind: "infantry", count: 72 },
    { kind: "archer", count: 12 },
  ],
  threat: "步兵主力壓向前線",
  limit: "林地縮短弓兵射程，影響衝鋒",
  hint: "適合補強步兵與長槍守線，不宜只依賴遠射。",
};
