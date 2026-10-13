import type { AnimationQuality } from "./animation-types";
import type { UnitLod } from "../rendering/unit-visual-definition";
import { qualitySettings } from "../data/quality-settings";

export function applyQualityToLod(baseLod: UnitLod, quality: AnimationQuality): UnitLod {
  return clampLod(baseLod + qualitySettings[quality].lodOffset);
}

export function poseSampleCount(lod: UnitLod, quality: AnimationQuality): number {
  const base = qualitySettings[quality].poseSamples;
  return Math.max(8, Math.round(base / Math.max(1, lod * 0.72 + 1)));
}

function clampLod(value: number): UnitLod {
  return Math.max(0, Math.min(4, Math.round(value))) as UnitLod;
}

