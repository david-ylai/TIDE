import type { ArmyGroup } from "../app/game-types";
import type { AnimationQuality } from "../animation/animation-types";
import { qualitySettings } from "../data/quality-settings";
import type { SoldierStore } from "./soldier-store";

export class FrontlineSystem {
  refresh(group: ArmyGroup, store: SoldierStore): number {
    let frontY = group.side === "player" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    for (let id = 0; id < store.createdCount; id += 1) {
      if (!store.aliveFlags[id] || store.groupIds[id] !== group.id) continue;
      frontY = group.side === "player"
        ? Math.min(frontY, store.positionsY[id])
        : Math.max(frontY, store.positionsY[id]);
    }
    if (!Number.isFinite(frontY)) return 0;
    const depth = group.troopTypeId === "phalanx" ? 25 : 29;
    let count = 0;
    for (let id = 0; id < store.createdCount; id += 1) {
      if (store.groupIds[id] !== group.id) continue;
      const frontline = Boolean(store.aliveFlags[id]) &&
        (group.side === "player" ? store.positionsY[id] <= frontY + depth : store.positionsY[id] >= frontY - depth);
      store.frontlineFlags[id] = frontline ? 1 : 0;
      if (frontline) count += 1;
    }
    return count;
  }

  selectVisualAttackers(group: ArmyGroup, store: SoldierStore, quality: AnimationQuality): number[] {
    const ranged = group.troopTypeId === "archer";
    if (!ranged) this.refresh(group, store);
    const maximum = ranged
      ? qualitySettings[quality].maxAnimatedRangedPerGroup
      : qualitySettings[quality].maxAnimatedMeleePerGroup;
    let eligible = 0;
    for (let id = 0; id < store.createdCount; id += 1) {
      if (!store.aliveFlags[id] || store.groupIds[id] !== group.id) continue;
      if (ranged || store.frontlineFlags[id]) eligible += 1;
    }
    const stride = Math.max(1, Math.ceil(eligible / Math.max(1, maximum)));
    const offset = group.id % stride;
    const selected: number[] = [];
    let candidate = 0;
    for (let id = 0; id < store.createdCount && selected.length < maximum; id += 1) {
      if (!store.aliveFlags[id] || store.groupIds[id] !== group.id) continue;
      if (!ranged && !store.frontlineFlags[id]) continue;
      if (candidate % stride === offset) selected.push(id);
      candidate += 1;
    }
    if (selected.length === 0) {
      for (let id = 0; id < store.createdCount; id += 1) {
        if (store.aliveFlags[id] && store.groupIds[id] === group.id) {
          selected.push(id);
          break;
        }
      }
    }
    return selected;
  }

  faceTarget(group: ArmyGroup, target: ArmyGroup, store: SoldierStore): void {
    const angle = Math.atan2(target.centerY - group.centerY, target.centerX - group.centerX) + Math.PI / 2;
    for (let id = 0; id < store.createdCount; id += 1) {
      if (store.aliveFlags[id] && store.groupIds[id] === group.id) store.facingAngles[id] = angle;
    }
  }
}

