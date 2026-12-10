import type { BattleRules } from "./rules";
import type { HeroCombatPolicy } from "./hero-policy";
import { createArrowTrajectory } from "./arrow-trajectory";
import { createTiming } from "./timing";
import { createCharge } from "./charge";
import { createCollision } from "./collision";
import { createEvents } from "./events";
import { createMotion } from "./motion";
import { createRunGuards } from "./run-guards";
import { createRunProjectiles } from "./run-projectiles";
import { createRunTactics } from "./run-tactics";
import { createCombat } from "./combat";
import { createFormationLayout } from "./formation-layout";
import { createSquadTactics } from "./squad-tactics";
import { createFormationSlots } from "./formation-slots";
import { createFormationMarch } from "./formation-march";
import { createLocalTargeting } from "./local-targeting";
import { createHighlandTactics } from "./highland-tactics";
import { createSteering } from "./steering";
import { createMovementRecovery } from "./movement-recovery";
import { createRangedDistance } from "./ranged-distance";
import { createRangedSupport } from "./ranged-support";
import { createPikeSupport } from "./pike-support";
import { createMovement } from "./movement";
import { createRegimentFormation } from "./regiment-formation";
import { createUnitState } from "./unit-state";
import { createSoldierStore } from "./soldier-store";
import { createSpatialIndex } from "./spatial-index";
import { createTerrainNavigation } from "./terrain-navigation";
import { createTerrain } from "./terrain";

// Bind rule data once per version. All mutable simulation state belongs to a battle instance.
export function createBattleKernel(rules: BattleRules, heroPolicy?: HeroCombatPolicy) {
  const arrowTrajectory = createArrowTrajectory(rules);
  const timing = createTiming(rules);
  const charge = createCharge(rules, timing);
  const collision = createCollision(rules);
  const events = createEvents(rules, timing);
  const motion = createMotion(rules, charge);
  const runGuards = createRunGuards(rules);
  const runProjectiles = createRunProjectiles(rules);
  const runTactics = createRunTactics(rules, charge);
  const combat = createCombat(rules, events, timing, motion, runGuards, runProjectiles, runTactics, charge, heroPolicy);
  const formationLayout = createFormationLayout(rules);
  const squadTactics = createSquadTactics(rules, timing);
  const formationSlots = createFormationSlots(rules);
  const formationMarch = createFormationMarch(rules, squadTactics, formationLayout, formationSlots);
  const localTargeting = createLocalTargeting(rules);
  const highlandTactics = createHighlandTactics(rules, localTargeting);
  const steering = createSteering(rules);
  const movementRecovery = createMovementRecovery(rules);
  const rangedDistance = createRangedDistance(rules);
  const rangedSupport = createRangedSupport(rules, formationLayout, rangedDistance);
  const pikeSupport = createPikeSupport(rules);
  const movement = createMovement(rules, formationSlots, squadTactics, steering, formationMarch, movementRecovery, charge, rangedSupport, pikeSupport, rangedDistance, localTargeting, highlandTactics);
  const regimentFormation = createRegimentFormation(rules);
  const unitState = createUnitState(rules, timing);
  const soldierStore = createSoldierStore(rules, unitState);
  const spatialIndex = createSpatialIndex(rules);
  const terrainNavigation = createTerrainNavigation(rules);
  const terrain = createTerrain(rules, terrainNavigation, arrowTrajectory);
  return Object.freeze({
    hz: rules.balance.hz,
    arrowTrajectory,
    timing,
    charge,
    collision,
    events,
    motion,
    runGuards,
    runProjectiles,
    runTactics,
    combat,
    formationLayout,
    squadTactics,
    formationSlots,
    formationMarch,
    localTargeting,
    highlandTactics,
    steering,
    movementRecovery,
    rangedDistance,
    rangedSupport,
    pikeSupport,
    movement,
    regimentFormation,
    unitState,
    soldierStore,
    spatialIndex,
    terrainNavigation,
    terrain,
  });
}

export type BattleKernel = ReturnType<typeof createBattleKernel>;
