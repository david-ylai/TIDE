import type { ArmyRoster, TroopTypeId } from "../app/game-types";
import { cloneArmyRoster } from "./army-roster";
import { troops } from "../data/troops";

export type RecruitAmount = 1 | 10 | 50 | 100 | "max";

export interface RecruitResult {
  troopTypeId: TroopTypeId;
  purchased: number;
  cost: number;
  goldAfter: number;
  rosterAfter: ArmyRoster;
}

export function recruit(roster: ArmyRoster, gold: number, troopTypeId: TroopTypeId, amount: RecruitAmount): RecruitResult {
  const troop = troops.find(item => item.id === troopTypeId);
  if (!troop) throw new Error(`未知兵種：${troopTypeId}`);
  const requested = amount === "max" ? Math.floor(gold / troop.recruitmentCost) : amount;
  const purchased = Math.max(0, Math.min(requested, Math.floor(gold / troop.recruitmentCost)));
  const cost = purchased * troop.recruitmentCost;
  const rosterAfter = cloneArmyRoster(roster);
  rosterAfter[troopTypeId] += purchased;
  return { troopTypeId, purchased, cost, goldAfter: gold - cost, rosterAfter };
}
