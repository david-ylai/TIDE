import type { ArmyGroup } from "../app/game-types";
import type { SoldierStore } from "./soldier-store";
import { SeededRandom } from "../infrastructure/seeded-random";

export function selectCasualties(group: ArmyGroup, store: SoldierStore, count: number, seed: number): number[] {
  const candidates = store.livingSoldiersInGroup(group.id);
  candidates.sort((a, b) => group.side === "player" ? store.positionsY[a] - store.positionsY[b] : store.positionsY[b] - store.positionsY[a]);
  const rng = new SeededRandom(seed + group.id * 131);
  const selected: number[] = [];
  const frontline = candidates.slice(0, Math.min(candidates.length, Math.max(count * 3, 12)));
  for (let i = 0; i < count && frontline.length > 0; i += 1) {
    const index = rng.int(0, frontline.length - 1);
    const [id] = frontline.splice(index, 1);
    selected.push(id);
  }
  return selected;
}
