import type { BattleRules } from "../rules";
import type { Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import type { createCharge } from "../charge";
import type { createLocalTargeting } from "./local-targeting";
import { behaviorOf, legalThrust } from "../melee-behavior";
import { createArcherAI } from "./archer-ai";
import { createSpearmanAI } from "./spearman-ai";
import { createShieldAI } from "./shield-ai";

// Public battle integration surface. Data modules may import ai-config directly.
export * from "./ai-config";
export { Envelopment, type ManeuverRecord } from "./envelopment";
export { FrontRank, type FrontRecord } from "./front-rank";
export { MovementArbiter } from "./movement-arbiter";
export { DynamicTargeting } from "./dynamic-targeting";
export { AttackBudget } from "./attack-budget";
export { ArmyTactics } from "./army-ai";
export { createSquadAI } from "./squad-ai";
export { createMovementRecovery } from "./movement-recovery";
export { createLocalTargeting } from "./local-targeting";
export { nearbyShields } from "./spearman-ai";
export { pikePocket, type PikePocket } from "./line-pike-support";
export { createPikeSupport } from "./pike-support";
export { createRangedDistance } from "./ranged-distance";
export { createRangedSupport } from "./ranged-support";
export { CavalryApproach } from "./cavalry-ai";
export { beginFollow, followStep, nextContact } from "./charge-follow";
export { crowdedChargeFront, lineFor, lineOffsets, type MountedLine } from "./mounted-line";
export { Relief } from "./relief";
export { RegimentFlanks, type RegimentFlank } from "./regiment-flanks";

/** Bind immutable rules and core legality checks. No battle or soldier is retained.
 * True consumes only this movement decision. Combat resolves the attack later. */
export function createSoldierAI(rules: BattleRules, targeting: ReturnType<typeof createLocalTargeting>,
  charge: ReturnType<typeof createCharge>) {
  const defend = createArcherAI(rules, targeting);
  const preparePike = createSpearmanAI(rules, charge);
  const holdScreen = createShieldAI(targeting);

  return function decide(unit: Soldier, store: SoldierStore, terrain: BattleTerrain,
    index: SpatialIndex, time: number, standby?: boolean): boolean {
    if (unit.attackAt >= 0) return !!rules.soldierAI?.coordination && unit.kind === "spearman";
    if (unit.garrison) return false;
    if (rules.soldierAI?.coordination) {
      if (unit.kind === "archer" && defend(unit, terrain, index, time)) return true;
      if (unit.kind === "spearman" && preparePike(unit, terrain, index, time)) return true;
      if (unit.meleeStyle === "shield" && holdScreen(unit, store, terrain, index)) return true;
    }
    if (!standby) return false;
    const target = targeting.nearestAttackTarget(unit, terrain, index, terrain.attackRange(unit),
      v => legalThrust(behaviorOf(rules,unit),unit,v,index));
    index.changeTarget(unit, target?.id ?? -1);
    if (target) unit.facing = Math.atan2(target.x-unit.x, unit.y-target.y);
    unit.stuck = undefined;
    return true;
  };
}
