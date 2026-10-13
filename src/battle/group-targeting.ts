import type { ArmyGroup } from "../app/game-types";

export function assignTargets(groups: ArmyGroup[], foes: ArmyGroup[]): void {
  for (const group of groups) {
    let best: ArmyGroup | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const foe of foes) {
      if (foe.aliveCount <= 0) continue;
      const distance = Math.hypot(foe.centerX - group.centerX, foe.centerY - group.centerY);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = foe;
      }
    }
    group.targetGroupId = best?.id ?? null;
  }
}
