import type { HeroKind, UnitKind, UnitStats } from "./model";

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

export interface RunUpgradeDefinition {
  id: string;
  name: string;
  description: string;
  tags: UpgradeTarget[];
  rarity: "common" | "rare";
  maxStacks: number;
  prerequisites: string[];
  exclusions: string[];
  effects: RunUpgradeEffect[];
  presentationKey: string;
  trigger: string;
  target: string;
  duration: string;
  cooldown: string;
  stacking: string;
  cap: string;
}
export interface RewardOffer {
  seed: number;
  offerId: string;
  settlementId: string;
  stage: number;
  candidates: string[];
  selectedId: string | null;
  ownedKinds: UnitKind[];
}
export type RunUpgradeStacks = Record<string, number>;
