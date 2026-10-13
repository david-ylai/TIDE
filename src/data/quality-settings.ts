import type { AnimationQuality } from "../animation/animation-types";

export interface AnimationQualitySettings {
  id: AnimationQuality;
  name: string;
  lodOffset: number;
  poseSamples: number;
  maxAnimatedMeleePerGroup: number;
  maxAnimatedRangedPerGroup: number;
  projectileVisualCap: number;
  effectVisualCap: number;
  shadowMaxLod: number;
  weaponTrailMaxLod: number;
}

export const qualitySettings: Record<AnimationQuality, AnimationQualitySettings> = {
  low: {
    id: "low",
    name: "低",
    lodOffset: 1,
    poseSamples: 16,
    maxAnimatedMeleePerGroup: 36,
    maxAnimatedRangedPerGroup: 48,
    projectileVisualCap: 72,
    effectVisualCap: 48,
    shadowMaxLod: 0,
    weaponTrailMaxLod: 0
  },
  medium: {
    id: "medium",
    name: "中",
    lodOffset: 0,
    poseSamples: 32,
    maxAnimatedMeleePerGroup: 72,
    maxAnimatedRangedPerGroup: 96,
    projectileVisualCap: 180,
    effectVisualCap: 90,
    shadowMaxLod: 1,
    weaponTrailMaxLod: 1
  },
  high: {
    id: "high",
    name: "高",
    lodOffset: -1,
    poseSamples: 64,
    maxAnimatedMeleePerGroup: 120,
    maxAnimatedRangedPerGroup: 160,
    projectileVisualCap: 280,
    effectVisualCap: 140,
    shadowMaxLod: 2,
    weaponTrailMaxLod: 2
  }
};
