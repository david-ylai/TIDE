import { lodBands } from "../data/lod-settings";
import type { AnimationQuality } from "../animation/animation-types";
import { applyQualityToLod } from "../animation/animation-quality-controller";

export function selectLod(visibleSoldiers: number, quality: AnimationQuality = "medium"): 0 | 1 | 2 | 3 | 4 {
  const base = lodBands.find(band => visibleSoldiers >= band.minVisible && visibleSoldiers <= band.maxVisible)?.id ?? 4;
  return applyQualityToLod(base, quality);
}

export function selectSoldierLod(
  baseLod: 0 | 1 | 2 | 3 | 4,
  quality: AnimationQuality,
  activeFrontlineAnimation: boolean
): 0 | 1 | 2 | 3 | 4 {
  if (!activeFrontlineAnimation || baseLod < 2 || quality === "low") return baseLod;
  return 1;
}
