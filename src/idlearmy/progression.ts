import type { UnitKind } from "../battle-core/domain";
import type { MeleeStyleId } from "../battle-core/melee-behavior";
import { idleArmyRules as rules } from "./data/foundation";

export type FormationTier = keyof typeof rules.tiers;
export type FormationQuality = 1 | 2 | 3 | 4;
export type FormationKind = UnitKind | "shield" | "swordsman";

export const coreUnitKind = (kind: FormationKind): UnitKind => kind === "shield" || kind === "swordsman" ? "infantry" : kind;
export const formationMeleeStyle = (kind: FormationKind): MeleeStyleId | undefined =>
  kind === "shield" ? "shield" : kind === "infantry" || kind === "swordsman" ? "sword" : kind === "spearman" ? "pike" : undefined;

/** Long-lived formation data. No HP, cooldown, slot, or casualty state lives here. */
export interface FormationProgress {
  readonly trialQuality?: FormationQuality;
  readonly id: string;
  readonly kind: FormationKind;
  readonly tier: FormationTier;
  readonly level: number;
  readonly soldierCount: number;
}

export interface ArmyProgress {
  readonly id: string;
  readonly formations: readonly FormationProgress[];
}

/** A display/classification boundary only: no equipment or stat curve is implied. */
export function formationQuality(
  formation: Pick<FormationProgress, "tier" | "level" | "trialQuality">,
): FormationQuality {
  if (formation.trialQuality !== undefined) return formation.trialQuality;
  if (formation.tier === "advanced") return 4;
  const [armored, heavy] = rules.normalQualityBreakpoints;
  return formation.level >= heavy ? 3 : formation.level >= armored ? 2 : 1;
}

export function initialFormation(
  id: string,
  kind: FormationKind,
): FormationProgress {
  return {
    id,
    kind,
    tier: "normal",
    level: 1,
    soldierCount: rules.initialSoldiers,
  };
}
