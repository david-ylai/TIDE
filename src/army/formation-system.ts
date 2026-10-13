import type { ArmyGroup } from "../app/game-types";
import type { SoldierStore } from "./soldier-store";
import { buildSlots, calculateFormationLayout } from "./soldier-layout";
import { formations } from "../data/formations";
import { balance } from "../data/balance";
import { SoldierState } from "./soldier-store";
import { isAttackActionState, SoldierActionState } from "../animation/animation-types";

export class FormationSystem {
  private readonly layoutKeys = new Map<number, string>();

  apply(group: ArmyGroup, store: SoldierStore, seed: number): void {
    this.reflow(group, store, seed);
  }

  updateSoldiers(group: ArmyGroup, store: SoldierStore, dt: number, seed: number): void {
    const layoutKey = `${group.formationId}:${group.aliveCount}`;
    if (this.layoutKeys.get(group.id) !== layoutKey) this.reflow(group, store, seed);
    const followRate = balance.formation.slotFollowRate;
    const t = 1 - Math.exp(-dt * followRate);
    for (let i = 0; i < store.createdCount; i += 1) {
      if (!store.aliveFlags[i] || store.groupIds[i] !== group.id) continue;
      store.previousPositionsX[i] = store.positionsX[i];
      store.previousPositionsY[i] = store.positionsY[i];
      const targetX = group.centerX + store.formationOffsetX[i] + store.visualOffsetX[i];
      const targetY = group.centerY + store.formationOffsetY[i] + store.visualOffsetY[i];
      store.positionsX[i] += (targetX - store.positionsX[i]) * t;
      store.positionsY[i] += (targetY - store.positionsY[i]) * t;
      store.locomotionPhases[i] = (store.locomotionPhases[i] + dt * 0.9) % 1;
      store.states[i] = group.engaged ? SoldierState.Fighting : SoldierState.Moving;
      const action = store.actionStates[i];
      if (action === SoldierActionState.Hit || action === SoldierActionState.Dying || isAttackActionState(action)) continue;
      if (group.routing) store.actionStates[i] = SoldierActionState.Routed;
      else if (group.engaged) store.actionStates[i] = SoldierActionState.Ready;
      else store.actionStates[i] = SoldierActionState.Marching;
      store.animationPhases[i] = store.locomotionPhases[i];
    }
  }

  private reflow(group: ArmyGroup, store: SoldierStore, seed: number): void {
    const formation = formations.find(item => item.id === group.formationId) ?? formations[0];
    const roleWidth = group.troopTypeId === "archer" && formation.id === "protect" ? 0.72 : 1;
    const width = balance.battleWidth * formation.widthMultiplier * roleWidth;
    const spacingX = group.troopTypeId === "phalanx" ? 15 : group.troopTypeId === "archer" ? 13 : 14;
    const livingIds = store.livingSoldiersInGroup(group.id);
    const openingPerRow = calculateFormationLayout(
      group.totalCount,
      width,
      spacingX,
      formation.depthSpacing,
      formation.id as "standard" | "shieldwall" | "protect" | "wide"
    ).perRow;
    const slots = buildSlots(
      livingIds.length,
      width,
      spacingX,
      formation.depthSpacing,
      seed + group.id * 97,
      formation.id as "standard" | "shieldwall" | "protect" | "wide",
      openingPerRow
    );
    for (let slotIndex = 0; slotIndex < livingIds.length; slotIndex += 1) {
      const soldierId = livingIds[slotIndex];
      const slot = slots[slotIndex] ?? { x: 0, y: 0 };
      store.formationOffsetX[soldierId] = slot.x;
      store.formationOffsetY[soldierId] = group.side === "player" ? slot.y : -slot.y;
    }
    this.layoutKeys.set(group.id, `${group.formationId}:${group.aliveCount}`);
  }
}
