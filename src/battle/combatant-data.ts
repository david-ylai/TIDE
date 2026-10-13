import type { ArmyGroup, Side, TroopData, TroopTypeId } from "../app/game-types";
import { enemies } from "../data/enemies";
import { troops } from "../data/troops";

export function getCombatantData(side: Side, troopTypeId: TroopTypeId): TroopData {
  const source = side === "player" ? troops : enemies;
  const data = source.find(item => item.id === troopTypeId);
  if (!data) throw new Error(`找不到 ${side} 的兵種資料：${troopTypeId}`);
  return data;
}

export function getGroupData(group: ArmyGroup): TroopData {
  return getCombatantData(group.side, group.troopTypeId);
}
