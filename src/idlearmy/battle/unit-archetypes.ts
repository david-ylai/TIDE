import type { UnitStats } from "../../battle-core/domain";
import type { MeleeBehavior } from "../../battle-core/melee-behavior";
import type { FormationKind } from "../progression";
import type { ArmyBattleConfiguration } from "./contracts";
import { snapshotBattleConfiguration } from "./runtime";
import { validateUnitProfile } from "./validation";

export type ArchetypeId = "swordsman" | "shield" | "spearman" | "archer" | "cavalry";
export interface UnitArchetype {
  readonly id: ArchetypeId;
  readonly status: "provisional";
  readonly stats: Readonly<UnitStats>;
  readonly weapon: "short" | "reach" | "bow" | "mounted";
  readonly behavior?: Readonly<MeleeBehavior>;
  /** No physical mass formula has been approved. Not an unused numeric stat. */
  readonly weight: "pending-design";
  readonly projectileSpeed?: number;
  readonly braceDot?: number;
  readonly braceDistance?: number;
  readonly charge?: { readonly runup: number; readonly damageMultiplier: number; readonly knockback: number };
}
export type UnitCatalog = Readonly<Record<ArchetypeId, UnitArchetype>>;

export function resolveArchetype(catalog: UnitCatalog, kind: FormationKind, modifiers: Partial<UnitStats> = {}) {
  const id = kind === "infantry" ? "swordsman" : kind;
  const unit = catalog[id];
  if (!unit || unit.id !== id) throw new Error(`Unknown archetype: ${id}`);
  const stats = Object.freeze({...unit.stats,...modifiers});
  validateUnitProfile(stats,1);
  const resolved={...structuredClone(unit),stats};
  if(resolved.behavior) {
    if(resolved.behavior.frontDefense)Object.freeze(resolved.behavior.frontDefense);
    Object.freeze(resolved.behavior);
  }
  if(resolved.charge)Object.freeze(resolved.charge);
  return Object.freeze(resolved);
}

/** Project into the existing single kernel; no second combat implementation. */
export function configureUnitCatalog(base: ArmyBattleConfiguration, catalog: UnitCatalog, version: string) {
  const ids: ArchetypeId[] = ["swordsman","shield","spearman","archer","cavalry"];
  const units = Object.fromEntries(ids.map(id => {
    const unit = resolveArchetype(catalog,id);
    if (unit.status !== "provisional" || unit.weight !== "pending-design") throw new Error("Unconfirmed unit design");
    return [id,unit];
  })) as unknown as UnitCatalog;
  const sword = units.swordsman, shield = units.shield, pike = units.spearman, bow = units.archer, cavalry = units.cavalry;
  if (!sword.behavior || !shield.behavior || !pike.behavior ||
      sword.behavior.weapon !== "short" || shield.behavior.weapon !== "short" || pike.behavior.weapon !== "reach" ||
      sword.weapon !== "short" || shield.weapon !== "short" || pike.weapon !== "reach" ||
      bow.weapon !== "bow" || cavalry.weapon !== "mounted" || !cavalry.charge ||
      !Number.isFinite(bow.projectileSpeed) || bow.projectileSpeed! <= 0 ||
      !Number.isFinite(pike.braceDot) || pike.braceDot! < -1 || pike.braceDot! > 1 ||
      !Number.isFinite(pike.braceDistance) || pike.braceDistance! <= 0)
    throw new Error("Invalid tactical archetype");
  return snapshotBattleConfiguration({...base,version,rulesVersion:"v4-archetypes-playtest-1",unitCatalog:units,
    rules:{...base.rules,directionalDefenseFacts:true,
      unitProfiles:{infantry:sword.stats,spearman:pike.stats,archer:bow.stats,cavalry:cavalry.stats},
      meleeBehaviors:{sword:sword.behavior,shield:shield.behavior,pike:pike.behavior},
      balance:{...base.rules.balance,projectileSpeed:bow.projectileSpeed!,pikeFrontalDot:pike.braceDot!,
        pikeStopDistance:pike.braceDistance!,chargeRunup:cavalry.charge.runup,
        chargeMultiplier:cavalry.charge.damageMultiplier,chargeKnockback:cavalry.charge.knockback},
    },
  });
}
