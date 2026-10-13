import type { Deployment, HeroKind } from "../model";

export interface BattleTrial {
  readonly id: "A" | "B" | "C";
  readonly name: string;
  readonly question: string;
  readonly friendly: readonly Deployment[];
  readonly enemies: readonly Deployment[];
}
export const battleTrials: readonly BattleTrial[] = [
  {
    id: "A",
    name: "正面交鋒",
    question: "前排倒下後，後方能否補位？",
    friendly: [
      { kind: "infantry", count: 48 },
      { kind: "spearman", count: 16 },
      { kind: "archer", count: 24 },
    ],
    enemies: [
      { kind: "infantry", count: 64 },
      { kind: "archer", count: 24 },
    ],
  },
  {
    id: "B",
    name: "側翼突破",
    question: "騎兵能否命中真正行動的敵方弓兵？",
    friendly: [
      { kind: "infantry", count: 48 },
      { kind: "spearman", count: 16 },
      { kind: "archer", count: 24 },
      { kind: "cavalry", count: 16 },
    ],
    enemies: [
      { kind: "infantry", count: 64 },
      { kind: "archer", count: 32 },
    ],
  },
  {
    id: "C",
    name: "長槍攔截",
    question: "正面架槍與側背命中是否有實際差別？",
    friendly: [
      { kind: "infantry", count: 48 },
      { kind: "spearman", count: 16 },
      { kind: "archer", count: 24 },
      { kind: "cavalry", count: 16 },
    ],
    enemies: [
      { kind: "infantry", count: 32 },
      { kind: "spearman", count: 32 },
      { kind: "archer", count: 32 },
    ],
  },
];
export const trialDefaults = { hero: "warrior" as HeroKind, seed: 1 };

// Measurement thresholds only. These do not influence battle AI or balance.
export const trialMeasurement = {
  movementSampleSeconds: 0.2,
  movementMinimum: 1.5,
  reversalDot: -0.5,
  frontContactRadius: 45,
  gapCandidateRadius: 65,
  gapFillRadius: 12,
  gapWatchSeconds: 4,
  pathSampleSpacing: 5,
} as const;
