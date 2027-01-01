import type { BattlefieldGeometry, Point, Rect, UnitStats } from "../../battle-core/domain";
import { validateDecisionIntervals } from "../../battle-core/decision-schedule";
import { meleeStyleIds } from "../../battle-core/melee-behavior";
import { idleArmyRules } from "../data/foundation";
import { idleArmyPrototypeRules } from "../data/prototype-battle-rules";
import { tacticalParameters, chargeImpact, soldierTickRate } from "../../battle-core/soldier-ai/ai-config";
import type { ArmyBattleConfiguration, ArmyBattleSetup } from "./contracts";

function invalid(path: string): never { throw new Error(`Invalid battle configuration: ${path}`); }
function number(value: number, path: string, min = 0, max = Infinity): void {
  if (!Number.isFinite(value) || value < min || value > max) invalid(path);
}
function positive(value: number, path: string): void {
  if (!Number.isFinite(value) || value <= 0) invalid(path);
}
function integer(value: number, path: string, min: number, max = Number.MAX_SAFE_INTEGER): void {
  number(value, path, min, max);
  if (!Number.isSafeInteger(value)) invalid(path);
}
function label(value: string, path: string): void {
  if (typeof value !== "string" || !value.trim()) invalid(path);
}
function shape(sample: unknown, value: unknown, path: string): void {
  if (typeof sample !== typeof value) invalid(path);
  if (typeof sample === "number") {
    // Direction cosines are signed; other scalar defaults are nonnegative.
    const dot = path.endsWith("Dot");
    number(value as number, path, dot ? -1 : 0, dot ? 1 : Infinity);
  } else if (Array.isArray(sample)) {
    if (!Array.isArray(value)) invalid(path);
  } else if (sample && typeof sample === "object") {
    if (!value || Array.isArray(value)) invalid(path);
    for (const [key, child] of Object.entries(sample))
      shape(child, (value as Record<string, unknown>)[key], `${path}.${key}`);
  }
}
function rect(r: Rect, path: string): void {
  number(r.x, `${path}.x`);
  number(r.y, `${path}.y`);
  positive(r.width, `${path}.width`);
  positive(r.height, `${path}.height`);
  number(r.x + r.width, `${path}.right`);
  number(r.y + r.height, `${path}.bottom`);
}
function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}
function geometry(w: BattlefieldGeometry): void {
  positive(w.width, "world.width");
  positive(w.height, "world.height");
  positive(w.maxZoom, "world.maxZoom");
  for (const key of ["frontY", "friendlyOriginY", "enemyFrontY"] as const)
    number(w[key], `world.${key}`, 0, w.height);
}

export function validateUnitProfile(stats: Readonly<UnitStats>, basePower: number): void {
  for (const key of ["hp", "radius", "interval"] as const) positive(stats[key], `unit.${key}`);
  for (const key of ["damage", "speed", "range", "windup"] as const) number(stats[key], `unit.${key}`);
  number(stats.armor, "unit.armor", 0, 1);
  number(basePower, "unit.basePower");
}

export function validateConfiguration(config: ArmyBattleConfiguration): void {
  label(config.version, "version");
  label(config.rulesVersion, "rulesVersion");
  if(config.tactics) {
    shape(tacticalParameters,config.tactics,"tactics");
    if(config.tactics.version!=="v43-tactics-1")invalid("tactics.version");
    if(config.tactics.deploymentBearing!==undefined&&config.tactics.deploymentBearing!==true)invalid("tactics.deploymentBearing");
    if(config.tactics.mountedNeighbourBearing!==undefined&&config.tactics.mountedNeighbourBearing!==true)invalid("tactics.mountedNeighbourBearing");
    for(const [key,value] of Object.entries(config.tactics))if(!["version","deploymentBearing","mountedNeighbourBearing"].includes(key)) {
      if(["interval","commitment","stalledSeconds","progressDistance"].includes(key))positive(value as number,`tactics.${key}`);
      else number(value as number,`tactics.${key}`);
    }
  }
  if (config.attackCadenceTrial !== undefined && config.attackCadenceTrial !== true) invalid("attackCadenceTrial");
  const { rules, limits, movement } = config;
  if (rules.directionalDefenseFacts !== undefined && rules.directionalDefenseFacts !== true)
    invalid("rules.directionalDefenseFacts");
  if (config.unitCatalog) {
    const ids = ["swordsman","shield","spearman","archer","cavalry"] as const;
    if (Object.keys(config.unitCatalog).length !== ids.length) invalid("unitCatalog.keys");
    for (const id of ids) {
      const unit=config.unitCatalog[id];
      if (!unit || unit.id !== id || unit.status !== "provisional" || unit.weight !== "pending-design")
        invalid(`unitCatalog.${id}`);
      validateUnitProfile(unit.stats,1);
      const core = id==="swordsman" ? "infantry" : id==="shield" ? undefined : id;
      if (core && Object.keys(unit.stats).some(key=>unit.stats[key as keyof UnitStats] !== rules.unitProfiles[core][key as keyof UnitStats]))
        invalid(`unitCatalog.${id}.projection`);
    }
    const catalog=config.unitCatalog;
    for (const [key,value,projected] of [
      ["projectileSpeed",catalog.archer.projectileSpeed,rules.balance.projectileSpeed],
      ["braceDot",catalog.spearman.braceDot,rules.balance.pikeFrontalDot],
      ["braceDistance",catalog.spearman.braceDistance,rules.balance.pikeStopDistance],
      ["chargeRunup",catalog.cavalry.charge?.runup,rules.balance.chargeRunup],
      ["chargeMultiplier",catalog.cavalry.charge?.damageMultiplier,rules.balance.chargeMultiplier],
      ["chargeKnockback",catalog.cavalry.charge?.knockback,rules.balance.chargeKnockback],
    ] as const) if(value!==projected || !Number.isFinite(value)) invalid(`unitCatalog.${key}.projection`);
  }
  shape(idleArmyPrototypeRules, rules, "rules");
  if (rules.engagement !== undefined && rules.engagement !== "v1") invalid("rules.engagement");
  if (rules.frontline !== undefined && (!["v1", "v2", "v3", "experiment", "pressure", "two-rank", "contact-wrap"].includes(rules.frontline) || rules.engagement !== "v1"))
    invalid("rules.frontline");
  if (rules.regimentFlanks !== undefined && (!["b1", "b2", "b3"].includes(rules.regimentFlanks) || rules.frontline !== "contact-wrap"))
    invalid("rules.regimentFlanks");
  if (rules.meleeContact !== undefined) {
    positive(rules.meleeContact.enemyScale, "rules.meleeContact.enemyScale");
    if (rules.meleeContact.enemyScale > 1 || rules.frontline !== "contact-wrap") invalid("rules.meleeContact");
    number(rules.meleeContact.preferredGap, "rules.meleeContact.preferredGap");
  }
  if (rules.independentFormationCommand !== undefined && rules.independentFormationCommand !== true)
    invalid("rules.independentFormationCommand");
  if (rules.sharedFrontage !== undefined) {
    if (rules.regimentFlanks !== "b3" || !rules.independentFormationCommand) invalid("rules.sharedFrontage");
    positive(rules.sharedFrontage.linkRadii, "rules.sharedFrontage.linkRadii");
    positive(rules.sharedFrontage.reachRadii, "rules.sharedFrontage.reachRadii");
    number(rules.sharedFrontage.surplusFraction, "rules.sharedFrontage.surplusFraction", 0, .5);
  }
  if (rules.dynamicFrontage !== undefined) {
    if (rules.frontline !== "contact-wrap") invalid("rules.dynamicFrontage");
    positive(rules.dynamicFrontage.reconsiderSeconds, "rules.dynamicFrontage.reconsiderSeconds");
    number(rules.dynamicFrontage.turnDot, "rules.dynamicFrontage.turnDot", 0, 1);
    const recovery = rules.dynamicFrontage.recovery;
    if (recovery !== undefined) {
      positive(recovery.rescan, "rules.dynamicFrontage.recovery.rescan");
      number(recovery.reposition, "rules.dynamicFrontage.recovery.reposition", recovery.rescan);
      number(recovery.release, "rules.dynamicFrontage.recovery.release", recovery.reposition);
    }
    const rejoin = rules.dynamicFrontage.rejoin;
    if (rejoin !== undefined) {
      if (!recovery) invalid("rules.dynamicFrontage.rejoin requires recovery");
      number(rejoin.searchRadii, "rules.dynamicFrontage.rejoin.searchRadii", 8, 32);
      integer(rejoin.maxLegs, "rules.dynamicFrontage.rejoin.maxLegs", 1, 6);
      positive(rejoin.detourSeconds, "rules.dynamicFrontage.rejoin.detourSeconds");
    }
  }
  if (rules.meleeBehaviors !== undefined) {
    if (!rules.dynamicFrontage?.rejoin || rules.meleeBehaviors === null) invalid("rules.meleeBehaviors requires local rejoin");
    for (const [id, style] of Object.entries(rules.meleeBehaviors)) {
      const path = `rules.meleeBehaviors.${id}`;
      if (!meleeStyleIds.some(key => key === id) || !style ||
          (style.weapon !== "short" && style.weapon !== "reach") || typeof style.flankFormation !== "boolean" ||
          typeof style.supportFromRear !== "boolean" || style.supportFromRear && style.weapon !== "reach") invalid(path);
      if (style.range !== undefined) positive(style.range, `${path}.range`);
      number(style.preferredGap, `${path}.preferredGap`, 0, 40);
      integer(style.ranks, `${path}.ranks`, 1, 3);
      number(style.cohesionRadii, `${path}.cohesionRadii`, 4, 32);
      number(style.wingRadii, `${path}.wingRadii`, 0, style.cohesionRadii);
      if (style.rearProbeSeconds !== undefined) {
        if (!style.supportFromRear) invalid(`${path}.rearProbeSeconds requires rear support`);
        number(style.rearProbeSeconds, `${path}.rearProbeSeconds`, 0, 5);
      }
      if (style.frontDefense) {
        number(style.frontDefense.dot, `${path}.frontDefense.dot`, 0, 1);
        number(style.frontDefense.damageFactor, `${path}.frontDefense.damageFactor`, 0, 1);
      }
      if (style.attackDot !== undefined) number(style.attackDot,`${path}.attackDot`,-1,1);
    }
  }
  if (rules.rangedLine !== undefined) number(rules.rangedLine.approachRadii, "rules.rangedLine.approachRadii", 1, 6);
  if (rules.highlandBowAscent !== undefined &&
      (rules.highlandBowAscent !== true || !rules.terrainMarch || !rules.highlandBowReengage || !rules.rangedLine))
    invalid("rules.highlandBowAscent");
  if (rules.soldierAI !== undefined) {
    const ai = rules.soldierAI;
    if (!ai || (ai.attackBatch !== undefined && (ai.attackBatch !== true || !ai.movementSnapshot)) ||
        (ai.movementSnapshot !== undefined && (ai.movementSnapshot !== true || ai.bowVariant !== "hold")) ||
        (ai.bowVariant !== undefined && (!ai.bowRanks || ai.bowCover ||
        !["lane","assist","both","hold","laneHold","assistHold"].includes(ai.bowVariant))) ||
        (ai.bowCover !== undefined && (ai.bowCover !== true || !ai.bowRanks)) ||
        (ai.bowRanks !== undefined && (ai.bowRanks !== true || !ai.bowPreview)) ||
        (ai.bowPreview !== undefined && (ai.bowPreview !== true || !ai.bowSlots)) ||
        (ai.bowSlots !== undefined && (ai.bowSlots !== true || !ai.bowApproach)) ||
        (ai.bowApproach !== undefined && (ai.bowApproach !== true || !ai.spearFacing)) ||
        (ai.spearFacing !== undefined && (ai.spearFacing !== true || !ai.mountedFocus)) ||
        (ai.mountedFocus !== undefined && (ai.mountedFocus !== true || !ai.mountedHandoff)) ||
        (ai.mountedHandoff !== undefined && (ai.mountedHandoff !== true || !ai.mountedRoutes)) ||
        (ai.mountedRoutes !== undefined && (ai.mountedRoutes !== true || !ai.mountedContinuity)) ||
        (ai.mountedContinuity !== undefined && (ai.mountedContinuity !== true || !ai.pursuitRecovery)) ||
        (ai.pursuitRecovery !== undefined && (ai.pursuitRecovery !== true || !ai.forwardTransit)) ||
        (ai.forwardTransit !== undefined && (ai.forwardTransit !== true || !ai.closingStrike)) ||
        (ai.closingStrike !== undefined && (ai.closingStrike !== true || !ai.stableApproach)) ||
        (ai.stableApproach !== undefined && (ai.stableApproach !== true || !ai.continuousRunup)) ||
        (ai.continuousRunup !== undefined && (ai.continuousRunup !== true || !ai.rollingTurn)) ||
        (ai.rollingTurn !== undefined && (ai.rollingTurn !== true || !ai.mountedReentry)) ||
        (ai.mountedReentry !== undefined && (ai.mountedReentry !== true || !ai.steadyCourse)) ||
        (ai.steadyCourse !== undefined && (ai.steadyCourse !== true || !ai.coordinatedPursuit)) ||
        (ai.coordinatedPursuit !== undefined && (ai.coordinatedPursuit !== true || !ai.shieldSupport)) ||
        (ai.shieldSupport !== undefined && (ai.shieldSupport !== true || !ai.pikeInterception)) ||
        (ai.pikeInterception !== undefined && (ai.pikeInterception !== true || !ai.breakthrough)) ||
        (ai.breakthrough !== undefined && (ai.breakthrough !== true || !ai.contactBatch)) ||
        (ai.contactBatch !== undefined && (ai.contactBatch !== true || !ai.momentumControl)) ||
        (ai.momentumControl !== undefined && (ai.momentumControl !== true || !ai.momentumImpact)) ||
        (ai.momentumImpact !== undefined && (ai.momentumImpact !== true || !ai.momentumRunup)) ||
        (ai.momentumRunup !== undefined && (ai.momentumRunup !== true ||
        !ai.simultaneousCharge || !ai.chargeWaves || !rules.cavalryTrial)) ||
        (ai.simultaneousCharge !== undefined && (ai.simultaneousCharge !== true ||
        ai.pairedFront!=="standard" || ai.pairedCharge || !ai.impact)) ||
        (ai.pairedCharge !== undefined && (ai.pairedCharge !== true || ai.pairedFront!=="standard")) ||
        (ai.pairedFront !== undefined && (!ai.frontSchedule ||
        (ai.pairedFront !== "standard" && ai.pairedFront !== "fast"))) ||
        (ai.frontSchedule !== undefined && (ai.frontSchedule !== true || !ai.mountedRecovery)) ||
        (ai.mountedRecovery !== undefined && (ai.mountedRecovery !== true || !ai.battleRecovery)) ||
        (ai.battleRecovery !== undefined && (ai.battleRecovery !== true || !ai.armyAllocation)) ||
        (ai.armyAllocation !== undefined && (ai.armyAllocation !== true || !ai.chargeWaves)) ||
        (ai.chargeWaves !== undefined && (ai.chargeWaves !== true || !ai.cavalryLanes)) ||
        (ai.cavalryLanes !== undefined && (ai.cavalryLanes !== true || !ai.envelopment)) ||
        (ai.envelopment !== undefined && (ai.envelopment !== true || !ai.frontRank)) ||
        (ai.frontRank !== undefined && (ai.frontRank !== true || !ai.arbitration)) ||
        (ai.arbitration !== undefined && (ai.arbitration !== true || !ai.distribution)) ||
        (ai.distribution !== undefined && (ai.distribution !== true || !ai.dynamicTargeting)) ||
        (ai.dynamicTargeting !== undefined && (ai.dynamicTargeting !== true || !ai.globalPursuit)) ||
        (ai.globalPursuit !== undefined && (ai.globalPursuit !== true || !ai.movingIntercept || !ai.relief)) ||
        (ai.movingIntercept !== undefined && (ai.movingIntercept !== true || !ai.integrated || !ai.intercept)) ||
        (ai.integrated !== undefined && ai.integrated !== true) || !rules.cavalryTrial || rules.balance.hz !== soldierTickRate || !config.tactics ||
        [ai.flank,ai.recovery,ai.intercept,ai.coordination,ai.relief].some(v => typeof v !== "boolean"))
      invalid("rules.soldierAI");
    const hit = ai.impact;
    if (hit !== undefined && (!hit || hit.bonus !== chargeImpact.bonus || hit.second !== chargeImpact.second ||
        hit.ticks !== chargeImpact.ticks || hit.stun !== chargeImpact.stun))
      invalid("rules.soldierAI.impact");
  }
  if (rules.cavalryTrial !== undefined) {
    if (!rules.rangedLine) invalid("rules.cavalryTrial requires the archer prototype");
    number(rules.cavalryTrial.speedGain, "rules.cavalryTrial.speedGain", 0, .5);
    number(rules.cavalryTrial.detourRatio, "rules.cavalryTrial.detourRatio", 1, 2);
    positive(rules.cavalryTrial.laneMargin, "rules.cavalryTrial.laneMargin");
    positive(rules.cavalryTrial.stallSeconds, "rules.cavalryTrial.stallSeconds");
    number(rules.cavalryTrial.contactMargin, "rules.cavalryTrial.contactMargin", 0, 5);
  }
  const { balance: b, charge, ai } = rules;
  if (b.hz !== idleArmyPrototypeRules.balance.hz) throw new Error("V4 foundation requires the standard battle tick rate");
  if (limits.initialSoldiers !== idleArmyRules.initialSoldiers ||
      limits.battleSeconds !== idleArmyRules.battleSeconds) invalid("limits: initial soldiers or time cap");
  integer(limits.playerFormationLimit, "limits.playerFormationLimit", 1, idleArmyRules.playerFormationLimit);
  for (const tier of ["normal", "advanced"] as const) {
    integer(limits.tiers[tier].soldierLimit, `limits.${tier}.soldierLimit`, limits.initialSoldiers, idleArmyRules.tiers[tier].soldierLimit);
    integer(limits.tiers[tier].levelLimit, `limits.${tier}.levelLimit`, 1, idleArmyRules.tiers[tier].levelLimit);
  }
  integer(b.capacity, "balance.capacity", 1, idleArmyPrototypeRules.balance.capacity);
  for (const key of ["collisionIterations", "squadSize", "formationLargeArmyCount"] as const)
    integer(b[key], `balance.${key}`, 1);
  for (const key of ["maxEffects", "stuckMaxAttempts"] as const) integer(b[key], `balance.${key}`, 0);
  for (const key of ["width", "height", "maxSeconds", "projectileSpeed", "collisionBroadphaseRadius",
    "formationTransition", "formationWidthStep", "slotSpacing"] as const)
    positive(b[key], `balance.${key}`);
  if (b.slotResume < b.slotArrival) invalid("balance.slotResume");
  b.steeringAngles.forEach(angle => number(angle, "balance.steeringAngles", 0, Math.PI));
  for (const key of ["formationContactFraction", "formationRangedContactFraction", "formationLargeMainRatio",
    "formationMaxWidthRatio", "softCollision"] as const) number(b[key], `balance.${key}`, 0, 1);
  number(ai.formationPaceQuantile, "ai.formationPaceQuantile", 0, 1);
  if (ai.formationPaceQuantile === 1) invalid("ai.formationPaceQuantile must be < 1");
  number(ai.reserveLossFraction, "ai.reserveLossFraction", 0, 1);
  if (ai.archer.resumeFireRange < ai.archer.minimumSafeRange) invalid("ai.archer.resumeFireRange");
  integer(ai.cavalry.maxRouteAttempts, "ai.cavalry.maxRouteAttempts", 0);
  integer(charge.maxTargets, "charge.maxTargets", 1);
  positive(charge.displacementStep, "charge.displacementStep");
  positive(rules.highlandNav.arrowArcDistance, "highlandNav.arrowArcDistance");
  integer(rules.regiment.formation.lanesPerFront, "regiment.lanesPerFront", 1);
  positive(rules.regiment.formation.laneSpacing, "regiment.laneSpacing");
  for (const key of ["maxNormalPerTick", "maxDeathPerTick"] as const)
    integer(rules.presentation[key], `presentation.${key}`, 0);
  for (const key of ["auraNeighbors", "auraQueriesPerTick", "projectileTargetsCap", "chargeTargetsCap"] as const)
    integer(rules.modifiers[key], `modifiers.${key}`, 0);
  geometry(rules.maps.legacy);
  for (const stats of Object.values(rules.unitProfiles)) validateUnitProfile(stats, 0);
  for (const [id, formation] of Object.entries(rules.formations)) {
    if (formation.id !== id || new Set(formation.order).size !== Object.keys(rules.unitProfiles).length ||
        formation.order.length !== Object.keys(rules.unitProfiles).length ||
        formation.order.some(kind => !Object.hasOwn(rules.unitProfiles, kind)) ||
        Object.values(formation.zones).some(zone => !["front", "second", "rear", "wings"].includes(zone)))
      invalid(`formations.${id}`);
    integer(formation.columns, `formations.${id}.columns`, 1);
    number(formation.widthRatio, `formations.${id}.widthRatio`, Number.EPSILON, 1);
  }
  for (const transitions of Object.values(rules.unitTransitions)) {
    if (transitions.some(state => !Object.hasOwn(rules.unitTransitions, state)) ||
        new Set(transitions).size !== transitions.length) invalid("unitTransitions");
  }
  for (const [id, t] of Object.entries(rules.terrains)) {
    t.obstacles.forEach(r => rect(r, `terrains.${id}.obstacles`));
    for (const z of t.zones) {
      rect(z, `terrains.${id}.zones`);
      number(z.speed, `terrains.${id}.speed`);
      number(z.range, `terrains.${id}.range`);
      if (z.rangeBonus !== undefined) number(z.rangeBonus, `terrains.${id}.rangeBonus`);
      if (typeof z.charge !== "boolean") invalid(`terrains.${id}.charge`);
    }
  }
  for (const [id, h] of Object.entries(rules.highlands)) {
    rect(h.platform, `highlands.${id}.platform`);
    if (h.id !== id || h.wallHeight < h.height || h.ramps.length === 0) invalid(`highlands.${id}`);
    positive(h.height, `highlands.${id}.height`);
    number(h.cover, `highlands.${id}.cover`, 0, 1);
    h.walls.forEach(wall => rect(wall, `highlands.${id}.walls`));
    for (const ramp of h.ramps) {
      rect(ramp, `highlands.${id}.ramps`);
      if (!contains(ramp, ramp.entry) || !contains(h.platform, ramp.exit)) invalid(`highlands.${id}.ramp endpoints`);
    }
  }
  if (config.decisionIntervals) validateDecisionIntervals(config.decisionIntervals);
  if (config.skills) for (const [id, skill] of Object.entries(config.skills)) {
    if (!/^[a-z][a-z0-9_-]*$/i.test(id)) invalid("skill ID");
    label(skill.label, `skills.${id}.label`);
  }
  if (movement && typeof movement.keepObstacleExitBounded !== "boolean") invalid("movement.keepObstacleExitBounded");
  if (movement?.traversal) {
    const { sweptTerrain, sharedObstacleRoutes, turnScale } = movement.traversal;
    if (typeof sweptTerrain !== "boolean" || typeof sharedObstacleRoutes !== "boolean") invalid("movement.traversal");
    for (const kind of Object.keys(rules.unitProfiles) as (keyof typeof turnScale)[])
      positive(turnScale[kind], `movement.turnScale.${kind}`);
    if (movement.traversal.passage) {
      const p = movement.traversal.passage;
      positive(p.fileGap, "movement.passage.fileGap");
      positive(p.mouthClearance, "movement.passage.mouthClearance");
      positive(p.recoveryWindow, "movement.passage.recoveryWindow");
      if (p.reviewPermits !== undefined && p.reviewPermits !== true) invalid("movement.passage.reviewPermits");
    }
  }
  if (movement?.regroup) {
    const r = movement.regroup;
    positive(r.startLag, "regroup.startLag");
    number(r.resumeLag, "regroup.resumeLag", 0, r.startLag);
    number(r.marchScale, "regroup.marchScale", 0, 1);
    number(r.maxTrailingFraction, "regroup.maxTrailingFraction", 0, 1);
    integer(r.maxTicks, "regroup.maxTicks", 1);
    integer(r.restTicks, "regroup.restTicks", 0);
  }
}

export function validateScene(scene: ArmyBattleSetup["scene"], rules: ArmyBattleConfiguration["rules"]): void {
  if (!Object.hasOwn(rules.terrains, scene.terrain)) throw new Error("Unknown terrain");
  if (scene.highlandId !== undefined &&
      !Object.hasOwn(rules.highlands, scene.highlandId))
    throw new Error("Unknown highland");
  if (scene.world) geometry(scene.world);
}
