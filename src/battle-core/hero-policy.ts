import type { HeroKind, Impact, SkillStatus, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";

/** Legacy hero rules may supply an order handler. IDLEARMY does not install one. */
export interface HeroCombatPolicy {
  readonly skills: Readonly<Record<HeroKind, { readonly windup: number; readonly cooldown: number }>>;
  rangedSpell?(kind: HeroKind): { readonly radius: number; readonly delay: number } | undefined;
  status(hero: Soldier, readyAt: number, time: number): SkillStatus | null;
  plan(hero: Soldier, kind: HeroKind, time: number, index: SpatialIndex, terrain: BattleTerrain):
    Omit<Impact, "id" | "sessionId" | "createdTick" | "dueTick" | "castId">[];
}
