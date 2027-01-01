import { soldierTickRate } from "./ai-config";
import type { Soldier, UnitKind } from "../domain";

export const siegeRules = Object.freeze({
  landedPercent: 40, controlPercent: 30, occupiers: 3,
  holdTicks: soldierTickRate, sortieTicks: 2 * soldierTickRate,
  soldiersPerLadder: 5, maxLadders: 5, builders: 2, work: 3 * soldierTickRate,
  capacity: 4, queueLimit: 4, spacing: Math.ceil(.4 * soldierTickRate),
  switchGain: soldierTickRate, protectedQueue: 2,
  climb: Object.freeze({ small: 1.5 * soldierTickRate, normal: 2 * soldierTickRate, large: 3 * soldierTickRate })
});

export type CastleSize = keyof typeof siegeRules.climb;
export type Regiment = string | number;
export type SiegeSoldier = Pick<Soldier, "id" | "kind" | "regimentId" | "squad" | "role">;
export const formationOf = (s: SiegeSoldier) => s.regimentId ?? s.squad;
export const isFoot = (kind: UnitKind) => kind === "infantry" || kind === "spearman";
export const ladderBudget = (initial: number) =>
  Math.min(siegeRules.maxLadders, Math.ceil(initial / siegeRules.soldiersPerLadder));

export interface WallSection {
  id: string;
  length: number;
}

export function checkTick(tick: number, previous?: number) {
  if (!Number.isSafeInteger(tick) || tick < 0 || (previous !== undefined && tick !== previous + 1))
    throw new RangeError("Siege needs one snapshot per consecutive simulation tick");
}
