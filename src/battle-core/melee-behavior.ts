import type { BattleRules } from "./rules";

export const meleeStyleIds = ["sword", "shield", "pike"] as const;
export type MeleeStyleId = (typeof meleeStyleIds)[number];

/** Optional doctrine for the shared melee planner. Not a second attack system. */
export interface MeleeBehavior {
  readonly weapon: "short" | "reach";
  readonly range?: number;
  readonly preferredGap: number;
  readonly ranks: 1 | 2 | 3;
  readonly cohesionRadii: number;
  readonly wingRadii: number;
  readonly flankFormation: boolean;
  readonly supportFromRear: boolean;
  readonly frontDefense?: { readonly dot: number; readonly damageFactor: number };
}

export function behaviorOf(rules: Pick<BattleRules, "meleeBehaviors">, unit: { readonly meleeStyle?: MeleeStyleId }) {
  return unit.meleeStyle === undefined ? undefined : rules.meleeBehaviors?.[unit.meleeStyle];
}
