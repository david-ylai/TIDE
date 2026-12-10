import type { HeroKind, UnitKind, UnitStats } from "./domain";

export type UpgradeTarget = UnitKind | HeroKind | "army";
export type RunUpgradeEffect =
  | {
      type: "statModifier";
      target: UpgradeTarget;
      stat: keyof UnitStats;
      add: number;
      cap: number;
    }
  | {
      type: "auraRule";
      rule: "shield" | "combined";
      radius: number;
      reduction: number;
      cap: number;
    }
  | {
      type: "holdRule";
      seconds: number;
      multiplier: number;
      movementTolerance: number;
    }
  | {
      type: "braceRule";
      rule: "steady" | "retaliate";
      amount: number;
      cooldown: number;
    }
  | {
      type: "projectileRule";
      rule: "pierce" | "volley";
      targets: number;
      multiplier: number;
      every: number;
    }
  | {
      type: "chargeRule";
      rule: "reform" | "breakthrough";
      distance: number;
      seconds: number;
      targets: number;
      radius: number;
    }
  | {
      type: "skillRule";
      hero: HeroKind | "army";
      rule: "guard" | "hunt" | "aftershock" | "cooldown";
      radius: number;
      seconds: number;
      multiplier: number;
      targets: number;
    };

export type ResolvedEffect<T extends RunUpgradeEffect["type"]> = Extract<
  RunUpgradeEffect, { type: T }
> & { stacks: number; upgradeId: string };

/** Optional resolved combat modifiers. The core has no knowledge of reward acquisition. */
export interface CombatEffectSource {
  get<T extends RunUpgradeEffect["type"]>(type: T, rule?: string): ResolvedEffect<T> | undefined;
}

export const noCombatEffects: CombatEffectSource = Object.freeze({ get: () => undefined });
