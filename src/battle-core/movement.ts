import { bowRanks } from "./soldier-ai/bow-ranks";
import { bowGaps } from "./soldier-ai/bow-slots";
import { adjacentArcher, continueMarch } from "./soldier-ai/mounted-continuity";
import { closingRange, closingStrike } from "./soldier-ai/closing-strike";
import { pressureLegClear } from "./frontage-pressure";
import { focusStep } from "./soldier-ai/mounted-focus";
import { approachHandoff, resumeRun } from "./soldier-ai/mounted-handoff";
import { openRoute } from "./soldier-ai/mounted-routes";
import { recoveryStep, slotBearing } from "./soldier-ai/pursuit-recovery";
import { transitBearing } from "./soldier-ai/forward-transit";
import { rollingTurn } from "./soldier-ai/rolling-turn";
import type { MovementMark } from "./observation";
import { BattleRecovery } from "./soldier-ai/battle-recovery";
import { coastStep } from "./soldier-ai/charge-waves";
import { liveTail } from "./soldier-ai/mounted-lanes";
import type { Point, Soldier, Squad, Team } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { FormationMarch, FormationPacePolicy } from "./formation-march";
import type { FormationCommandPlanner } from "./regiment-formation";
import type { createFormationSlots } from "./formation-slots";
import type { createSquadTactics } from "./squad-tactics";
import type { createSteering } from "./steering";
import type { createFormationMarch } from "./formation-march";
import type { createCharge } from "./charge";
import type { createHighlandTactics } from "./highland-tactics";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";
import {
  MovementArbiter, createSoldierAI, followStep, type createMovementRecovery, type createRangedSupport,
  type createPikeSupport, type createRangedDistance, type createLocalTargeting,
} from "./soldier-ai/soldier-ai";
import { angleDelta } from "./movement-policy";
import { ContactLine, type ContactPlanner } from "./contact-line";
import { EffectiveFrontage } from "./effective-frontage";
import { bodyPathClear, forwardOf } from "./contact-space";
import { behaviorOf, legalThrust } from "./melee-behavior";
import { bowCorrection } from "./soldier-ai/bow-approach";
import { firingApproach } from "./ranged-line";

export function createMovement(
  rules: BattleRules,
  formationSlots: ReturnType<typeof createFormationSlots>,
  squadTactics: ReturnType<typeof createSquadTactics>,
  steering: ReturnType<typeof createSteering>,
  formationMarch: ReturnType<typeof createFormationMarch>,
  movementRecovery: ReturnType<typeof createMovementRecovery>,
  charge: ReturnType<typeof createCharge>,
  rangedSupport: ReturnType<typeof createRangedSupport>,
  pikeSupport: ReturnType<typeof createPikeSupport>,
  rangedDistance: ReturnType<typeof createRangedDistance>,
  localTargeting: ReturnType<typeof createLocalTargeting>,
  highlandTactics: ReturnType<typeof createHighlandTactics>,
) {
  const { balance: B, formations, modifiers: rewardRules, ai: A } = rules;
  const { assignSlots } = formationSlots;
  const { isBacklineRaid, locateSquads, planSquadRoutes, riderDestination, squadMarchOrigin, squadClearance } = squadTactics;
  const { steerAroundAllies } = steering;
  const { advanceRegimentSquads } = formationMarch;
  const { recoverBlockedMovement } = movementRecovery;
  const { isControlled, canCharge, closeForCharge } = charge;
  const variant = rules.soldierAI?.bowVariant;
  const guardLane = rules.soldierAI?.bowCover || variant==="lane" || variant==="both" || variant==="laneHold";
  const holdOnLoss = rules.soldierAI?.bowCover || variant==="hold" || variant==="laneHold" || variant==="assistHold";
  const decideSoldier = createSoldierAI(rules, localTargeting, charge);
  const { rangedSupportPositions } = rangedSupport;
  const { pikeSupportPositions } = pikeSupport;
  const { rangedRetreat } = rangedDistance;
  const { localMeleeTarget, meleeApproach, canStrike, nearestAttackTarget } = localTargeting;
  const strictEngagement = rules.engagement === "v1";
  const contactWrap = rules.frontline === "contact-wrap";
  const twoRanks = rules.frontline === "two-rank" || contactWrap;
  const pressure = rules.frontline === "pressure" || twoRanks;
  const experimentalFrontage = rules.frontline === "experiment" || pressure;
  const { planHighlandRoutes, highlandIntent } = highlandTactics;

  function moveStep(
    unit: Soldier,
    destination: Point,
    speed: number,
    dt: number,
    terrain: BattleTerrain,
    index: SpatialIndex,
    time: number,
    engaging = false,
    avoid?: Point,
    inFile = false,
    protectBodies = false,
    committedLeg = false,
    previousTravel?: Point,
  ): void {
    if (inFile && (!terrain.canMove(unit, destination, unit.stats.radius) ||
        Math.hypot(unit.x - destination.x, unit.y - destination.y) < 0.10)) return;
    const path = inFile || protectBodies ? destination : terrain.waypoint(unit, destination, unit.stats.radius);
    const recovering = !inFile && !protectBodies && recoverBlockedMovement(unit, path, index, terrain, time);
    const to = inFile || protectBodies ? path : steerAroundAllies(
      unit,
      path,
      index,
      terrain,
      time,
      engaging || recovering,
      avoid,
    );
    let dx = to.x - unit.x,
      dy = to.y - unit.y;
    let distance = Math.hypot(dx, dy);
    // Arrival tolerance must stay below a slowed squad's per-tick advance.
    if (distance < B.arrivalEpsilon) return;
    let step = Math.min(
      distance,
      speed * terrain.sample(unit.x, unit.y).speed * dt *
        (!inFile && rules.cavalryTrial && unit.kind === "cavalry" && (!unit.chargeSpent || rules.soldierAI?.momentumRunup && unit.chargeGoal) &&
          terrain.sample(unit.x, unit.y).charge ? 1 + rules.cavalryTrial.speedGain *
          Math.min(1, unit.chargeDistance / B.chargeRunup) : 1),
    );
    const cavalrySweep = !!rules.cavalryTrial && unit.kind === "cavalry";
    const experimental = (protectBodies || cavalrySweep) && experimentalFrontage;
    // A new objective behind a released rider or a firing line needs a
    // turn in place. Bending the old leg by 60 degrees can trace a circle.
    const steady=rules.soldierAI?.steadyCourse && !inFile && !terrain.highland &&
      (unit.kind==="archer" || unit.kind==="cavalry" && unit.chargeSpent && !unit.chargeArmed);
    const course = experimental && terrain.traversal ? unit.mountedTurn : undefined;
    let aim = course ? Math.atan2(dx, -dy) : 0;
    if (course?.returning && unit.chargeGoal && unit.target < 0) {
      const heading = transitBearing(unit, course, unit.chargeGoal, aim, distance,
        () => !!index.nearest(unit, B.localEngage),
        p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision));
      if (heading !== undefined) {
        course.corrected = true;
        aim = heading;
        // An armed rider keeps the normal charge turn limit below.
        if (!steady) {
          dx = Math.sin(aim);
          dy = -Math.cos(aim);
          distance = 1;
        }
      }
    }
    if (steady && course?.vacantSlot && unit.target < 0 && distance <= 2 * unit.stats.radius) {
      // While the formation waits, face the new front instead of shuffling
      // between adjacent empty slots. Never hold an attack or reservation.
      if (!unit.chargeGoal && course.redirected && (course.orderTicks ?? 0) < 6) {
        unit.facing = course.bearing;
        unit.movementWait = "turn";
        return;
      }
      if (unit.chargeGoal) aim = slotBearing(unit, course.bearing, aim, unit.chargeGoal, B.localEngage,
        radius => !!index.nearest(unit, radius),
        p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision));
    }
    if (steady && course?.resumeRun && !committedLeg)
      aim = resumeRun(unit, course.bearing, aim,
        p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision)) ?? aim;
    const planTurn = (heading: number) => steady && course ?
      rollingTurn(course, unit.heading, heading, step, B.facingTurnRate * dt,
        !!rules.soldierAI?.continuousRunup && unit.chargeDistance > 0) : undefined;
    let turnPlan = planTurn(aim);
    if (turnPlan?.step && course?.trail && unit.target < 0 && !committedLeg) {
      const route = openRoute(unit, course.trail, turnPlan.heading, turnPlan.step, course.bearing,
        p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision));
      if (route !== undefined) {
        course.side = undefined;
        turnPlan = planTurn(route);
      }
    }
    if (turnPlan) {
      unit.facing = turnPlan.heading;
      if (!turnPlan.step) {
        unit.movementWait = "turn";
        return;
      }
      dx = Math.sin(turnPlan.heading);
      dy = -Math.cos(turnPlan.heading);
      distance = 1;
      step = turnPlan.step;
    } else if(steady && experimental && Math.abs(angleDelta(Math.atan2(dx,-dy),unit.heading))>Math.PI/2){
      unit.facing=Math.atan2(dx,-dy);
      unit.movementWait="turn";
      return;
    }
    if (!turnPlan && experimental && terrain.traversal && !committedLeg) {
      const heading = Math.atan2(dx, -dy);
      const turn = angleDelta(heading, unit.heading), limit = B.facingTurnRate * dt * terrain.traversal.turnScale[unit.kind];
      if (Math.abs(turn) > limit) {
        unit.facing = heading;
        if (Math.abs(turn) > Math.PI * .6) {
          unit.movementWait = "turn";
          if (rules.soldierAI?.recovery) unit.stuck=undefined;
          return;
        }
        const angle = unit.heading + Math.sign(turn) * limit;
        dx = Math.sin(angle); dy = -Math.cos(angle); distance = 1;
      }
    }
    if ((protectBodies || cavalrySweep) && (rules.frontline === "v3" || experimental)) {
      const legalStep = (x: number, y: number): boolean => {
        const next = { x: unit.x + x, y: unit.y + y };
        return terrain.canMove(unit, next, unit.stats.radius) &&
          bodyPathClear(unit, next, index, false, unit, true,
            experimental ? B.softCollision : 1, terrain.opposingPathScale, terrain.friendlyRadius);
      };
      if (steady && unit.bowTrail) {
        const correction = bowCorrection(unit, unit.bowTrail.points, dx / distance * step, dy / distance * step,
          () => nearestAttackTarget(unit, terrain, index, terrain.attackRange(unit) + (rules.soldierAI?.bowRanks ? 4 : 2) * unit.stats.radius),
          legalStep, holdOnLoss);
        if (correction) {
          if (!correction.travel) {
            unit.facing = correction.heading;
            unit.movementWait = "turn";
            return;
          }
          dx = Math.sin(correction.heading);
          dy = -Math.cos(correction.heading);
          distance = 1;
        }
      }
      if (!steady && previousTravel && dx * previousTravel.x + dy * previousTravel.y < -.15 * distance *
          Math.hypot(previousTravel.x, previousTravel.y)) {
        // An established leg can bend around traffic, but does not instantly
        // reverse into the following rank on a new short-waypoint decision.
        const previous = Math.atan2(previousTravel.y, previousTravel.x);
        const toward = angleDelta(Math.atan2(dy, dx), previous);
        const preferred = Math.sign(toward) || 1;
        const heading = [preferred, -preferred].map(sign => previous + sign * Math.PI / 3)
          .find(angle => legalStep(Math.cos(angle) * step, Math.sin(angle) * step));
        if (heading === undefined) { unit.movementWait = "body"; return; }
        dx = Math.cos(heading); dy = Math.sin(heading); distance = 1;
      }
      if (!legalStep(dx / distance * step, dy / distance * step)) {
        if (turnPlan || !engaging) {
          if (experimental) unit.movementWait = terrain.canMove(unit, {
            x: unit.x + dx / distance * step, y: unit.y + dy / distance * step,
          }, unit.stats.radius) ? "body" : "terrain";
          return;
        }
        const heading = Math.atan2(dy, dx), side = unit.id % 2 ? 1 : -1;
        const trial = [0.5 * side, -0.5 * side, 0.95 * side, -.95 * side].map(angle => ({
          x: Math.cos(heading + angle) * step, y: Math.sin(heading + angle) * step,
        })).find(p => legalStep(p.x, p.y));
        if (!trial) {
          if (experimental) unit.movementWait = terrain.canMove(unit, {
            x: unit.x + dx / distance * step, y: unit.y + dy / distance * step,
          }, unit.stats.radius) ? "body" : "terrain";
          return;
        }
        dx = trial.x;
        dy = trial.y;
        distance = step = Math.hypot(dx, dy);
      }
    }
    if (terrain.traversal && !experimental) {
      const facing = Math.atan2(dx, -dy);
      if (Math.abs(angleDelta(facing, unit.heading)) > B.facingTurnRate * dt * terrain.traversal.turnScale[unit.kind]) {
        unit.facing = facing;
        unit.stuck = undefined;
        return;
      }
    }
    if (protectBodies && rules.frontline !== "v3" && !experimental) {
      const next = { x: unit.x + (dx / distance) * step, y: unit.y + (dy / distance) * step };
      if (!terrain.canMove(unit, next, unit.stats.radius) ||
          !bodyPathClear(unit, next, index, false, unit, true, 1, 1, terrain.friendlyRadius)) return;
    }
    unit.x += (dx / distance) * step;
    unit.y += (dy / distance) * step;
    unit.moving = true;
    terrain.constrain(unit);
    unit.intendedTravel = { x: unit.x - unit.prevX, y: unit.y - unit.prevY };
  }

  function finishRun(unit:Soldier,target:Soldier){
    if(!rules.soldierAI?.chargeWaves || !unit.chargeSpent || unit.chargeDistance<=0)return false;
    const room=Math.hypot(target.x-unit.x,target.y-unit.y)-unit.stats.radius-target.stats.radius;
    return room>0 && unit.chargeDistance+room>=B.chargeRunup;
  }

  function closeMounted(unit: Soldier, target: Soldier, terrain: BattleTerrain, index: SpatialIndex, dt: number, time: number,
    travel?: Point, arbiter?: MovementArbiter, mark?:MovementMark) {
    if (!rules.cavalryTrial || (!canCharge(unit, time, terrain) && !finishRun(unit,target)) || closeForCharge(unit, target)) return;
    if(rules.soldierAI?.chargeWaves && unit.chargeSpent)unit.chargeGoal={x:target.x,y:target.y};
    unit.movementIntent = "engaging";
    arbiter?.replace(unit.id,"impact");
    if (arbiter && !arbiter.commit(unit.id)) return;
    mark?.("step");
    moveStep(unit, meleeApproach(unit, target, 0), unit.stats.speed, dt, terrain, index, time,
      true, undefined, false, true, true, travel);
    mark?.("units");
  }

  function moveArmy(
    store: SoldierStore,
    squads: Squad[],
    hero: Soldier | undefined,
    index: SpatialIndex,
    terrain: BattleTerrain,
    time: number,
    dt: number,
    formation?: FormationMarch,
    regiments?: FormationCommandPlanner,
    decisions?: DecisionSchedule,
    marchPace?: FormationPacePolicy,
    contactLine?: ContactPlanner,
    arbiter?: MovementArbiter,
    lethal?: ReadonlySet<number>,
    mark?: MovementMark,
  ): void {
    const advance: typeof moveStep = arbiter || mark ? (...args) => {
      if (arbiter && !arbiter.commit(args[0].id)) return;
      mark?.("step");
      moveStep(...args);
      mark?.("units");
    } : moveStep;
    store.setTime(time);
    index.prepareTargetClaims(store.units);
    const center = hero ? teamCenter(squads, store, 0) : null;
    for (const squad of squads) {
      if (time >= squad.reformAt) {
        if (!contactLine || !squad.regimentId || !squad.slots || terrain.highland ||
            !["infantry", "spearman"].includes(squad.kind) ||
            (experimentalFrontage && squad.kind !== "infantry")) assignSlots(squad, store);
        squad.reformAt = time + B.formationRefresh;
      }
    }
    const positions = locateSquads(squads, store);
    mark?.("orders");
    regiments?.update(positions, terrain, dt, decisions, index, mark);
    mark?.("routes");
    if (regiments) terrain.passages?.update(positions, regiments.commands, index, time, dt);
    const fileGoals = terrain.passages?.goals.size ? terrain.passages.goals : undefined;
    const assaultRoutes = planHighlandRoutes(
      positions,
      terrain,
      regiments?.commands,
      decisions,
      dt,
      time,
      index,
    );
    const routes = terrain.highland
      ? new Map<number, Point>()
      : planSquadRoutes(positions, terrain, time, regiments?.commands, decisions);
    mark?.("march");
    const bySquad = new Map(positions.map((p) => [p.squad.id, p]));
    // Snapshot contact before any soldier moves, independent of iteration order.
    const firing = rules.rangedLine?.coordinated && !terrain.highland
      ? new Set(positions.filter(p => p.squad.kind === "archer" &&
        p.living.some(u => nearestAttackTarget(u, terrain, index, terrain.attackRange(u)))).map(p => p.squad.id))
      : undefined;
    const constrained = terrain.definition.obstacles.length > 0;
    const gaps = rules.soldierAI?.bowSlots && firing && !constrained
      ? bowGaps(positions, firing, terrain, index, time, dt, B.softCollision,
        (u, range) => nearestAttackTarget(u, terrain, index, range), id => store.get(id),
        u => isControlled(u,time) || time < (u.castUntil ?? 0), rules.soldierAI.bowPreview, rules.soldierAI.bowRanks) : undefined;
    const ranks = rules.soldierAI?.bowRanks && gaps && firing
      ? bowRanks(positions, firing, terrain, index, time, dt, B.softCollision, gaps,
        (u, range) => nearestAttackTarget(u, terrain, index, range), id => store.get(id),
        u => isControlled(u,time) || time < (u.castUntil ?? 0), guardLane) : undefined;
    const clearances = new Map(
      constrained ? positions.map((p) => [p.squad.id, squadClearance(p)]) : [],
    );
    if (!terrain.highland) formation?.advance(positions, index, terrain, dt);
    const rangedSupport = terrain.highland
      ? new Map<number, Point & { closing: boolean }>()
      : rangedSupportPositions(positions, store, terrain, formation?.anchors);
    const pikeSupport = terrain.highland
      ? new Map<number, Point>()
      : pikeSupportPositions(positions, store);
    for (const mean of positions) {
      const { squad, living } = mean;
      if (squad.regimentId) continue;
      if (formation && (squad.kind !== "cavalry" || constrained)) continue;
      const destination = routes.get(squad.id);
      if (!destination) continue;
      // The anchor tracks real members. A jammed rear cannot pull its squad through the front.
      const lead = living.find((u) => u.stats.speed > 0) ?? living[0];
      const nearest = index.nearest(
        lead,
        squad.kind === "archer" ? terrain.attackRange(lead) : B.meleeHoldRange,
      );
      const waiting =
        nearest &&
        (!isBacklineRaid(squad) ||
          Math.hypot(lead.x - nearest.x, lead.y - nearest.y) <=
            lead.stats.range + nearest.stats.radius);
      const path = terrain.waypoint(squad, destination, clearances.get(squad.id));
      const dx = path.x - squad.x,
        dy = path.y - squad.y,
        distance = Math.hypot(dx, dy) || 1;
      const speed =
        (squad.kind === "cavalry"
          ? lead.stats.speed
          : Math.min(B.squadAdvance, lead.stats.speed)) *
        terrain.sample(mean.x, mean.y).speed;
      squad.advancing = !waiting;
      const step = waiting ? 0 : Math.min(distance, speed * dt);
      squad.x += (dx / distance) * step;
      squad.y += (dy / distance) * step;
      const origin = terrain.definition.obstacles.length
        ? squadMarchOrigin(mean)
        : mean;
      const leadDistance = Math.hypot(squad.x - origin.x, squad.y - origin.y);
      if (leadDistance > B.anchorLead) {
        squad.x = origin.x + ((squad.x - origin.x) / leadDistance) * B.anchorLead;
        squad.y = origin.y + ((squad.y - origin.y) / leadDistance) * B.anchorLead;
      }
    }

    const sharedPaths = terrain.traversal?.sharedObstacleRoutes && constrained && !terrain.highland
      ? new Map<number, readonly Point[]>() : undefined;
    if (regiments)
      advanceRegimentSquads(
        positions,
        regiments.commands,
        terrain,
        dt,
        routes,
        assaultRoutes,
        marchPace ? Math.round(time * B.hz) : 0,
        marchPace,
        sharedPaths,
        decisions,
        terrain.passages?.squads,
      );
    mark?.("front");
    if (regiments) contactLine?.update(positions, regiments.commands, terrain, index, terrain.passages?.squads, time, lethal, mark);
    if (arbiter) {
      mark?.("recovery");
      arbiter.recovery?.update(positions,regiments?.commands,contactLine,store,terrain,Math.round(time*B.hz),time,lethal,
        u=>isControlled(u,time) || time<(u.castUntil??0), (u,v)=>canStrike(u,v,terrain,terrain.attackRange(u)));
      mark?.("claims");
      // Reserve explicit orders only. Projected window routes are transient planner hints.
      for (const u of store.units) {
        if (u.hp<=0) continue;
        const cmd=u.regimentId ? regiments?.commands.get(u.regimentId) : undefined;
        const line=contactLine?.get(u.id);
        const options: Parameters<MovementArbiter["propose"]>[2]=[];
        if (isControlled(u,time) || time<(u.castUntil??0)) options.push({task:"safety"});
        if (u.attackAt>=0 && (store.get(u.attackTarget)?.hp??0)>0) options.push({task:"windup"});
        if (fileGoals?.has(u.id) && !options.length) options.push({task:"passage"});
        if ((u.followThrough || u.coast) && !options.length) options.push({task:"impact"});
        if (cmd?.standby || cmd?.chaseReserve?.has(u.id)) options.push({task:"reserve"});
        // GlobalPursuit has already checked loss/stall, transit and local engagement.
        // Its replacement order invalidates slots on the abandoned line.
        else if (cmd?.pursuit?.has(u.id)) options.push({task:"reinforce"});
        else {
          const mounted=cmd?.mountedContact && !u.chargeSpent;
          const flank=cmd?.flankManeuver;
          if (mounted || (flank?.phase==="march" && !u.chargeSpent && u.kind==="cavalry"))
            options.push({task:"charge"});
          else if (flank?.phase==="march" && !line) options.push({task:"flank"});
          if (line && !mounted && !line.reason && contactLine?.shouldMove(u,line)) {
            const task: "gap"|"fill"|"flank"|"attack"|"march"=line.maneuver==="gap" ? "gap" : line.role==="fill" ? "fill" : line.role==="outer" || line.role==="extension" ?
              "flank" : line.stage==="engage" || line.reservation ? "attack" : "march";
            const claim=task==="march" || (!line.reservation && task!=="fill") ? undefined :
              {kind:task,point:line.reservation??line.point,route:line.lineSquad,target:line.approachTarget??line.guard} as const;
            options.push({task,claim});
          }
          if(arbiter.recovery?.goal(u.id) || cmd?.reinforcements?.has(u.id) && !cmd.flankManeuver && !cmd.bracing)
            options.push({task:"reinforce"});
          if (!options.some(o=>o.task==="march")) options.push({task:"march"});
        }
        arbiter.propose(u,terrain.friendlyRadius(u)*B.softCollision,options);
      }
      mark?.("resolve");
      arbiter.resolve(store,terrain);
    }
    mark?.("units");
    const front = hero ? store.units.filter(
      (u) =>
        u.team === 0 &&
        !u.hero &&
        u.hp > 0 &&
        u.kind !== "archer" &&
        u.kind !== "cavalry",
    ) : [];
    const escort = !hero ? [] : front.length
      ? front
      : store.units.filter((u) => u.team === 0 && !u.hero && u.hp > 0);
    let heroAnchor: Point = center ?? hero ?? { x: 0, y: 0 };
    if (hero && escort.length) {
      const sortedY = escort.map((u) => u.y).sort((a, b) => a - b);
      const frontY = sortedY[Math.floor(sortedY.length * 0.25)];
      const nearby = escort.filter((u) => u.y <= frontY + B.squadSpacingY);
      heroAnchor = {
        x: nearby.reduce((sum, u) => sum + u.x, 0) / nearby.length,
        y:
          frontY +
          formations[squads.find((s) => s.team === 0)?.formation ?? "standard"]
            .hero[hero.heroKind ?? "warrior"].escortY,
      };
    }
    const actors = rules.soldierAI?.movementSnapshot
      ? index.movementActors(store.units) : store.units;
    for (const unit of actors) {
      if (rules.soldierAI?.recovery && unit.attackAt>=0) unit.stuck=undefined;
      const bowTrail = unit.bowTrail;
      if (bowTrail) unit.bowTrail = undefined;
      const lastTurn = unit.mountedTurn, moved = unit.moving;
      const blocked = unit.movementWait === "body";
      const armedFront = unit.armedFront;
      if (armedFront !== undefined) unit.armedFront = undefined;
      const previousSide = unit.movementWait === "turn" ? lastTurn : undefined;
      if (unit.mountedTurn) unit.mountedTurn = undefined;
      const previousTravel = contactWrap && unit.moving ? unit.intendedTravel : undefined;
      unit.prevX = unit.x;
      if (contactLine?.stable) unit.supportForward = undefined;
      unit.prevY = unit.y;
      unit.moving = false;
      unit.intendedTravel = { x: 0, y: 0 };
      if (experimentalFrontage) unit.movementWait = undefined;
      unit.movementIntent = "holding";
      if (unit.hp <= 0) continue;
      if(rules.soldierAI?.chargeWaves && unit.kind==="cavalry"){
        unit.coastingStep=false;
        unit.chargeGoal=undefined;
        if(unit.coast){
          if((unit.coast.until===undefined || Math.round(time*B.hz)<=unit.coast.until) &&
            unit.attackAt<0 && !isControlled(unit,time) && time>=(unit.castUntil??0) &&
            !fileGoals?.has(unit.id) && !terrain.passages?.squads.has(unit.squad) &&
            coastStep(unit,terrain,index,rules,dt,()=>!arbiter || arbiter.commit(unit.id))){
            index.changeTarget(unit,-1);
            continue;
          }
          unit.coast=undefined;
          if(arbiter?.task(unit.id)==="impact")arbiter.replace(unit.id,"march");
        }
      }
      if (unit.preparingPike) unit.preparingPike = false;
      if (arbiter?.task(unit.id)==="safety") {
        if(!rules.soldierAI?.momentumControl || !isControlled(unit,time) ||
            (unit.followThrough?.until??0)<=Math.round(time*B.hz))unit.followThrough=undefined;
        unit.stuck=undefined;
        continue;
      }
      if (arbiter?.task(unit.id)==="windup") {
        unit.followThrough=undefined;
        continue;
      }
      if (unit.followThrough) {
        if (!isControlled(unit,time) && !fileGoals?.has(unit.id) &&
            followStep(unit,Math.round(time*B.hz),rules,terrain,index,
              arbiter ? () => arbiter.commit(unit.id) : undefined)) {
          index.changeTarget(unit,-1);
          continue;
        }
        unit.followThrough=undefined;
        if (arbiter?.task(unit.id)==="impact") arbiter.replace(unit.id,"march");
      }
      if (isControlled(unit, time) || time < (unit.castUntil ?? 0)) {
        unit.stuck = undefined;
        continue;
      }
      const command = unit.regimentId ? regiments?.commands.get(unit.regimentId) : undefined;
      // Crossing the run-up threshold must not send a rider back to the
      // discarded slot. Carry only a correction made on the preceding tick.
      if (rules.soldierAI?.mountedHandoff && unit.kind === "cavalry" && unit.chargeArmed &&
          unit.chargeSpent && unit.attackAt < 0)
        unit.armedFront = command?.targetSquad;
      const continuing = lastTurn?.corrected && lastTurn.squad === command?.targetSquad;
      if (rules.soldierAI?.rollingTurn && unit.kind === "cavalry" && unit.chargeSpent && (!unit.chargeArmed || continuing) &&
          unit.attackAt < 0 && !unit.recharge && !unit.coastingStep && !terrain.highland &&
          !terrain.passages?.squads.has(unit.squad) && command?.targetSquad !== undefined) {
        const first = contactLine?.firstMountedOpponent?.get(unit.squad);
        const next = bySquad.get(command.targetSquad);
        if (first !== undefined && !bySquad.has(first) && next && next.squad.team !== unit.team) {
          unit.mountedTurn = { squad: command.targetSquad, bearing: Math.atan2(next.x-unit.x, unit.y-next.y),
            previous: previousSide?.squad === command.targetSquad ? previousSide.side : undefined };
          if (rules.soldierAI.mountedRoutes && unit.target < 0) {
            const trail = lastTurn?.trail ?? [];
            if (trail.length >= 12) trail.shift();
            trail.push({ x: unit.x, y: unit.y });
            unit.mountedTurn.trail = trail;
          }
          if (rules.soldierAI.forwardTransit) {
            if (rules.soldierAI.pursuitRecovery) {
              const prior = lastTurn?.squad === command.targetSquad ? lastTurn.recovery : undefined;
              // A one-tick distant order was immediately replaced by a local one.
              // Discard the old route only during this initial handoff.
              if (lastTurn?.recovery) {
                unit.mountedTurn.previousSlotAdjustment = !!prior && lastTurn.slotAdjusted;
                unit.mountedTurn.redirected = prior ? lastTurn.redirected : lastTurn.orderTicks === 1 &&
                  Math.hypot(lastTurn.recovery.x - unit.x, lastTurn.recovery.y - unit.y) > 32 * unit.stats.radius &&
                  Math.hypot(next.x - unit.x, next.y - unit.y) <= B.localEngage;
              }
              unit.mountedTurn.recovery = { x: next.x, y: next.y, count: next.living.length,
                idle: prior && !moved ? Math.min(5, prior.idle + 1) : 0, remaining: 0 };
            }
            unit.mountedTurn.continuing = continuing;
            unit.mountedTurn.orderTicks = lastTurn?.squad === command.targetSquad
              ? Math.min(6, (lastTurn.orderTicks ?? 0) + 1) : 1;
          }
        }
      }
      const contact = command?.mountedContact;
      // Arrival of the lead rank releases the march route, not every rider's
      // momentum. Only an existing run-up may finish during the tail window.
      if (contact && !unit.chargeSpent && unit.attackAt < 0 &&
          ((contact.activeTail ? !contact.activeTail.has(unit.id) :
            contact.dynamic ? !liveTail(unit,contact.forward,store.units,terrain,dt) : time >= contact.until) ||
            unit.chargeDistance <= 0 ||
            (unit.chargeStoppedSeconds ?? 0) >= dt*(contact.retainMarch?3:1) ||
            !contact.activeTail && !contact.dynamic && unit.chargeDistance + (contact.until-time)*unit.stats.speed*(1+rules.cavalryTrial!.speedGain) < B.chargeRunup ||
            terrain.passages?.squads.has(unit.squad))) {
        unit.chargeSpent = true;
        // Route handoff alone is not a physical stop.
        if(!rules.soldierAI?.momentumRunup){
          unit.chargeArmed = false;
          unit.chargeDistance = 0;
          unit.chargeHeading = undefined;
          unit.chargeStoppedSeconds = 0;
        }
      }
      const file = fileGoals?.get(unit.id);
      if (file) {
        unit.stuck = unit.avoidance = undefined;
        if (unit.attackAt >= 0 && (store.get(unit.attackTarget)?.hp ?? 0) > 0) continue;
        const reach = terrain.attackRange(unit);
        const lock = strictEngagement ? store.get(unit.target) : undefined;
        let target: Soldier | undefined;
        if (file.phase !== "evacuate") {
          if (!strictEngagement) target = index.nearest(unit, reach + B.collisionBroadphaseRadius);
          else if (lock && canStrike(unit, lock, terrain, reach)) target = lock;
          else if ((lock && lock.hp <= 0) || ((decisions?.due("targeting") ?? true) && time >= unit.thinkAt)) {
            decisions?.record("targeting");
            target = nearestAttackTarget(unit, terrain, index, reach);
            unit.thinkAt = time + B.thinkInterval;
          }
        }
        if (file.phase !== "evacuate" && target && Math.hypot(target.x - unit.x, target.y - unit.y) <= reach + target.stats.radius &&
            terrain.canAttack(unit, target, unit.kind === "archer")) {
          arbiter?.replace(unit.id,"attack");
          index.changeTarget(unit, target.id);
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
        } else {
          index.changeTarget(unit, -1);
          unit.movementIntent = file.phase === "queue" ? "repositioning" : "marching";
          advance(unit, file.goal, unit.stats.speed, dt, terrain, index, time, false, undefined, file.phase !== "egress");
        }
        continue;
      }
      if (decideSoldier(unit, store, terrain, index, time, command?.standby || command?.chaseReserve?.has(unit.id))) {
        arbiter?.replace(unit.id,unit.target<0 && (command?.standby || command?.chaseReserve?.has(unit.id)) ? "reserve" : "defense");
        continue;
      }
      if (unit.recharge) {
        if (time < unit.recharge.until) continue;
        if (
          time < unit.recharge.expires &&
          Math.hypot(unit.x - unit.recharge.x, unit.y - unit.recharge.y) >
            rewardRules.reformArrival
        ) {
          unit.movementIntent = "repositioning";
          advance(
            unit,
            unit.recharge,
            unit.stats.speed,
            dt,
            terrain,
            index,
            time,
          );
          continue;
        }
        if (time < unit.chargeReadyAt) continue;
        unit.recharge.settledUntil ??= time + unit.recharge.restSeconds;
        if (time < unit.recharge.settledUntil) continue;
        unit.recharge = undefined;
        unit.chargeDistance = 0;
        unit.chargeArmed = false;
        if (unit.raid) unit.raid.phase = "runup";
      }
      const squad = squads[unit.squad];
      const pursuit = command?.pursuit?.get(unit.id) ??
        (arbiter?.task(unit.id)==="reinforce" ? arbiter.recovery?.goal(unit.id) ?? command?.reinforcements?.get(unit.id) : undefined);
      if(rules.soldierAI?.chargeWaves && unit.kind==="cavalry" && unit.chargeSpent &&
          !terrain.highland && !squad?.holdArea && !command?.standby && !command?.waiting){
        const front=bySquad.get(command?.targetSquad??-1);
        const goal=pursuit??(front && front.squad.team!==unit.team ? front : undefined);
        if(goal)unit.chargeGoal={x:goal.x,y:goal.y};
      }
      if (pursuit !== undefined && unit.attackAt < 0 && (!arbiter || arbiter.task(unit.id)==="reinforce")) {
        const style = behaviorOf(rules, unit);
        if (!nearestAttackTarget(unit, terrain, index, terrain.attackRange(unit),
          v => legalThrust(style, unit, v, index))) {
          index.changeTarget(unit, -1);
          unit.movementIntent = "marching";
          advance(unit, pursuit, unit.stats.speed, dt, terrain, index, time, true, undefined,
            false, true, false, previousTravel);
          continue;
        }
      }
      const flank = command?.flankManeuver;
      if (command && flank?.phase === "march" && (!(flank.impactLine ||
          flank.mountedApproach && rules.cavalryTrial?.individualMelee) || !unit.chargeSpent) &&
          !terrain.passages?.squads.has(unit.squad)) {
        if (unit.attackAt >= 0) continue;
        if (rules.regimentFlanks !== "b1") {
          const reach = terrain.attackRange(unit), locked = store.get(unit.target);
          const threat = locked && canStrike(unit, locked, terrain, reach) ? locked :
            nearestAttackTarget(unit, terrain, index, reach);
          const runup=!!flank.impactLine && !!threat && !unit.chargeSpent &&
            terrain.sample(unit.x,unit.y).charge && unit.chargeDistance +
            Math.max(0,Math.hypot(threat.x-unit.x,threat.y-unit.y)-unit.stats.radius-threat.stats.radius)>=B.chargeRunup;
          if (threat && (!runup || canCharge(unit,time,terrain))) {
            index.changeTarget(unit, threat.id);
            unit.facing = Math.atan2(threat.x - unit.x, unit.y - threat.y);
            closeMounted(unit, threat, terrain, index, dt, time, previousTravel, arbiter, mark);
            continue;
          }
        }
        index.changeTarget(unit, -1);
        unit.movementIntent = "marching";
        const offset = flank.offsets.get(unit.id)!;
        const dx = command.destination.x - flank.center.x, dy = command.destination.y - flank.center.y;
        const lead = Math.min(1, (flank.slotLead??B.anchorLead) / (Math.hypot(dx, dy) || 1));
        const next = { x: flank.center.x + dx * lead + offset.x, y: flank.center.y + dy * lead + offset.y };
        let speed=flank.braking ? unit.stats.speed*.7 : unit.stats.speed;
        if(flank.slotLead!==undefined) {
          const d=Math.hypot(dx,dy)||1;
          const slotAdvance=(dx*(next.x-unit.x)+dy*(next.y-unit.y))/d;
          // Stay in motion while a rotating cone catches up with its leading riders.
          const forward=rules.soldierAI?.cavalryLanes && flank.impactLine ?
            Math.max(slotAdvance,flank.slotLead*.25) : slotAdvance;
          if(forward<0) continue;
          const lateral=(dy*(next.x-unit.x)-dx*(next.y-unit.y))/d;
          const correction=Math.max(0,Math.abs(lateral)-unit.stats.radius*(flank.mountedApproach ? .4 : .15));
          const lateralCorrection=Math.sign(lateral)*Math.min(correction,flank.mountedApproach ? forward*.43 : Infinity);
          next.x=unit.x+(dx*forward+dy*lateralCorrection)/d;
          next.y=unit.y+(dy*forward-dx*lateralCorrection)/d;
          speed*=Math.min(1,forward/Math.max(1,flank.slotLead*.45));
        }
        advance(unit, next,
          speed, dt, terrain, index, time, true, undefined, false, true, true, previousTravel);
        continue;
      }
      if (terrain.highland || squad?.holdArea) {
        const assault = assaultRoutes.get(unit.squad);
        const slot = unit.hero
          ? heroAnchor
          : terrain.formationSlot(
              { x: squad.x + unit.slotX, y: squad.y + unit.slotY },
              unit.slotX,
              clearances.get(unit.squad)!,
              unit.stats.radius,
            );
        const intent = highlandIntent(
          unit,
          assault,
          terrain,
          index,
          store,
          heroAnchor,
          regiments,
          unit.regimentId ? slot : undefined,
          decisions,
          squad?.holdArea,
          time,
        );
        if (intent.destination)
          advance(
            unit,
            intent.destination,
            unit.stats.speed,
            dt,
            terrain,
            index,
            time,
            intent.engaging,
            undefined,
            !!squad?.holdArea || !!assault?.goals && intent.destination===assault.goals.get(unit.id),
            !!rules.highlandBowAscent && unit.kind==="archer" && !unit.garrison,
            false,
            previousTravel,
          );
        continue;
      }
      const line = contact && !unit.chargeSpent ? undefined : contactLine?.get(unit.id);
      if (rules.soldierAI?.mountedHandoff && blocked && !line && !pursuit && unit.mountedTurn &&
          armedFront === unit.mountedTurn.squad && !index.nearest(unit, B.localEngage))
        unit.mountedTurn.resumeRun = true;
      // A vacant, close rank slot far from combat is another return order.
      if (unit.mountedTurn?.recovery && line?.stage === "engage" && !line.forward &&
          !line.reservation && !line.maneuver && line.approachTarget === undefined &&
          (line.role === "rank" || line.role === "outer")) {
        unit.mountedTurn.vacantSlot = true;
        if (unit.chargeGoal && line.role === "rank" &&
            Math.hypot(unit.x - line.point.x, unit.y - line.point.y) < 2 * unit.stats.radius &&
            !index.nearest(unit, 26 * unit.stats.radius)) unit.mountedTurn.returning = true;
      }
      const style = behaviorOf(rules, unit);
      const thrust = style?.weapon === "reach" ? (target: Soldier) => legalThrust(style, unit, target, index) : undefined;
      const radial = !!rules.dynamicFrontage && (unit.kind === "infantry" || !!style ||
        !!rules.cavalryTrial && unit.kind === "cavalry") && !!unit.regimentId && !unit.garrison;
      if (contactLine?.stable) unit.supportForward = line?.forward;
      if (line) {
        const committed = store.get(unit.attackTarget);
        if (unit.attackAt >= 0 && (radial || (committed?.hp ?? 0) > 0)) continue;
        if (unit.attackAt >= 0) unit.attackAt = -1;
        const lock = store.get(unit.target);
        const reach = terrain.attackRange(unit);
        const forward = line.forward;
        const allowed = forward ? (target: Soldier) => forwardOf(unit, target, forward) && (!thrust || thrust(target)) : thrust;
        let target = lock && (!allowed || allowed(lock)) && canStrike(unit, lock, terrain, reach) ? lock : undefined;
        // Once the original opponent is gone, a fully armed rider may
        // finish its run through a clear opening in the assigned front.
        if (rules.soldierAI?.closingStrike && unit.chargeGoal && unit.chargeArmed && !target &&
            time >= unit.cooldown && line.stage === "engage" && !line.maneuver && !forward &&
            !line.reservation && arbiter?.task(unit.id) !== "reserve" &&
            !terrain.passages?.squads.has(unit.squad) && command?.targetSquad !== undefined) {
          const first = contactLine?.firstMountedOpponent?.get(unit.squad);
          const foes = first !== undefined && !bySquad.has(first) ? bySquad.get(command.targetSquad)?.living : undefined;
          if (foes?.length) {
            const claims = (id: number) => index.targetClaims(id);
            const limit = closingRange(foes, claims);
            if (limit && !nearestAttackTarget(unit, terrain, index, reach)) {
              const plan = closingStrike(unit, foes, limit, rules.charge.maxTurn, claims,
                foe => !lethal?.has(foe.id) && terrain.canAttack(unit, foe, false),
                foe => meleeApproach(unit, foe, reach),
                point => pressureLegClear(unit, unit, point, terrain, index, B.softCollision));
              if (plan) {
                index.changeTarget(unit, plan.foe.id);
                unit.movementIntent = "engaging";
                advance(unit, plan.point, unit.stats.speed, dt, terrain, index, time,
                  true, undefined, false, true, false, previousTravel);
                continue;
              }
            }
          }
        }
        const holdingLock = !line.pressure && contactLine?.stable && lock && lock.hp > 0 && (!allowed || allowed(lock)) &&
          Math.hypot(lock.x - unit.x, lock.y - unit.y) <= reach + lock.stats.radius + unit.stats.radius * 0.5 &&
          terrain.canAttack(unit, lock, false) && time < unit.thinkAt;
        if (!target && (radial || line.stage === "engage" || line.pressure || (lock && lock.hp <= 0) || ((decisions?.due("targeting") ?? true) && time >= unit.thinkAt))) {
          decisions?.record("targeting");
          target = nearestAttackTarget(unit, terrain, index, reach, allowed);
          unit.thinkAt = time + (contactLine?.stable ? Math.max(B.thinkInterval, 0.35) : B.thinkInterval);
        }
        // A replacement advances while not committed, but can defend itself at
        // the actual destination or against a body physically blocking its path.
        const approaching = contactLine!.shouldMove(unit, line);
        if (rules.soldierAI?.mountedContinuity && unit.kind === "cavalry" && unit.chargeSpent &&
            !terrain.highland && !terrain.passages?.squads.has(unit.squad) && command?.targetSquad !== undefined) {
          const clear = (p: Point) => pressureLegClear(unit, unit, p, terrain, index, B.softCollision);
          if (target && line.stage === "engage" && !forward && !line.maneuver && !line.reservation) {
            const plan = adjacentArcher(unit, target, time, dt, reach, terrain, index, lethal,
              foe => meleeApproach(unit, foe, reach), clear);
            if (plan) {
              if (!canStrike(unit, plan.foe, terrain, reach)) {
                advance(unit, plan.point, unit.stats.speed, dt, terrain, index, time,
                  true, undefined, false, true, false, previousTravel);
                if (unit.moving) {
                  index.changeTarget(unit, plan.foe.id);
                  unit.movementIntent = "engaging";
                  continue;
                }
              } else target = plan.foe;
            }
          } else if (!target && !approaching && line.role === "reserve" && unit.chargeGoal) {
            const first = contactLine?.firstMountedOpponent?.get(unit.squad);
            if (first !== undefined && !bySquad.has(first)) {
              const point = continueMarch(unit, line, arbiter?.task(unit.id) === "march",
                () => !!index.nearest(unit, B.localEngage), clear, bySquad.get(command.targetSquad)?.living.length ?? 0);
              if (point) {
                index.changeTarget(unit, -1);
                unit.movementIntent = "marching";
                advance(unit, point, unit.stats.speed, dt, terrain, index, time,
                  true, undefined, false, true, false, previousTravel);
                continue;
              }
            }
          }
        }
        const keepMarching = contactLine?.activeFronts && (line.role === "extension" || line.role === "fill");
        const keepFormation = !!line.stage && line.stage !== "engage" && !line.pressure && approaching;
        if (target && (radial || !keepFormation && (!approaching || line.role === "rank" || (contactLine?.stable && line.role !== "fill" && !keepMarching)) ||
          Math.hypot(unit.x - target.x, unit.y - target.y) < unit.stats.radius + target.stats.radius + 1)) {
          arbiter?.replace(unit.id,"attack");
          index.changeTarget(unit, target.id);
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
          if (contactLine?.stable) unit.avoidance = unit.stuck = undefined;
          if(rules.soldierAI?.chargeWaves && unit.chargeSpent && (canCharge(unit,time,terrain) || finishRun(unit,target))){
            closeMounted(unit,target,terrain,index,dt,time,previousTravel,arbiter,mark);
            continue;
          }
          const contact = rules.meleeContact;
          if (contact && (unit.kind === "infantry" || style) && unit.cooldown - time >= dt) {
            const dx = target.x - unit.x, dy = target.y - unit.y;
            const gap = Math.hypot(dx, dy);
            const preferred = Math.min(reach + target.stats.radius,
              (unit.stats.radius + target.stats.radius) * contact.enemyScale + (style?.preferredGap ?? contact.preferredGap));
            if (gap > preferred + B.arrivalEpsilon) {
              // A deliberate short step straight toward the committed target.
              // No detour or movement on windup / the next attack-ready tick.
              const scale = (gap - preferred) / gap;
              advance(unit, { x: unit.x + dx * scale, y: unit.y + dy * scale }, unit.stats.speed,
                dt, terrain, index, time, false, undefined, false, true, true);
              if (unit.moving) unit.movementIntent = "engaging";
            }
          }
        } else {
          index.changeTarget(unit, holdingLock ? lock.id : -1);
          if (approaching && (!holdingLock || keepFormation)) {
            unit.movementIntent = "repositioning";
            // Only an established repeat run can borrow a local bearing. For
            // slots with no foe ID, do not infer a target after a >90° bend.
            if (rules.soldierAI?.continuousRunup && unit.chargeGoal && unit.chargeRound &&
                unit.chargeDistance >= B.chargeRunup / 2 && !terrain.passages?.squads.has(unit.squad) &&
                ((line.reengaging && line.approachTarget !== undefined) ||
                  (line.stage === "engage" && line.role === "rank" && (unit.chargeTurn ?? 0) <= 90))) {
              const first = contactLine?.firstMountedOpponent?.get(unit.squad);
              if (first !== undefined && !bySquad.has(first)) {
                const foe = line.approachTarget === undefined
                  ? index.nearest(unit, B.chargeRunup / 2 + 2 * unit.stats.radius)
                  : store.get(line.approachTarget);
                if (foe && foe.hp > 0 && foe.team !== unit.team && terrain.canAttack(unit, foe, false))
                  unit.chargeGoal.approach = { x: foe.x, y: foe.y };
              }
            }
            // Only ordinary close wing slots may brake earlier. Leave explicit
            // gap and flank maneuvers to the existing planner.
            if (rules.soldierAI?.stableApproach && unit.mountedTurn && line.stage === "engage" &&
                line.role === "outer" && !line.maneuver && unit.chargeDistance >= unit.stats.radius) {
              const dx = line.point.x - unit.x, dy = line.point.y - unit.y;
              const bearing = unit.mountedTurn.bearing;
              unit.mountedTurn.rearWing = Math.hypot(dx, dy) <= 2.5 * unit.stats.radius &&
                dx * Math.sin(bearing) - dy * Math.cos(bearing) < 0;
            }
            const detour = line.stage ? !contactWrap && !line.pressure && (line.stage === "engage" || line.stage === "breakthrough")
              : contactLine?.activeFronts ? line.role === "rank" || line.role === "fill"
              : !contactLine?.stable || line.role === "extension" || line.role === "fill";
            const handoff = rules.soldierAI?.mountedHandoff && unit.mountedTurn &&
              line.stage === "engage" && !line.forward && !line.maneuver &&
              (line.role === "rank" || line.role === "outer") ?
              approachHandoff(unit, unit.mountedTurn, lastTurn, line.point,
                line.approachTarget === undefined ? undefined : store.get(line.approachTarget), blocked,
                p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision)) : undefined;
            const focus = !handoff && rules.soldierAI?.mountedFocus && unit.mountedTurn &&
              line.stage === "engage" && line.role === "rank" && !line.forward && !line.maneuver ?
              focusStep(unit, unit.mountedTurn, lastTurn, line.point,
                line.approachTarget === undefined ? undefined : store.get(line.approachTarget),
                () => index.nearest(unit, 4 * unit.stats.radius),
                p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision)) : undefined;
            advance(unit, focus ?? handoff ?? line.point, unit.stats.speed, dt, terrain, index, time, detour, undefined, false,
              !!line.forward || !!contactLine?.activeFronts,
              (!contact || !!rules.cavalryTrial?.stableMeleeRoute && !!unit.chargeSpent && !!line.reengaging) &&
                pressure && !!line.stage && line.stage !== "prepare", previousTravel);
          }
        }
        continue;
      }
      if (radial) {
        if (unit.attackAt >= 0) continue;
        const locked = store.get(unit.target);
        const target = locked && (!thrust || thrust(locked)) && canStrike(unit, locked, terrain) ? locked :
          nearestAttackTarget(unit, terrain, index, terrain.attackRange(unit), thrust);
        if (target) {
          index.changeTarget(unit, target.id);
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
          closeMounted(unit, target, terrain, index, dt, time, previousTravel, arbiter, mark);
          continue;
        }
        if (contact && !unit.chargeSpent) {
          index.changeTarget(unit, -1);
          unit.movementIntent = "engaging";
          advance(unit, { x: unit.x + contact.forward.x * B.anchorLead,
            y: unit.y + contact.forward.y * B.anchorLead }, unit.stats.speed, dt, terrain, index,
            time, false, undefined, false, true);
          continue;
        }
      }
      const raidGoal = !rules.cavalryTrial &&
        squad &&
        riderDestination(
          unit,
          squad,
          bySquad.get(squad.order?.targetSquad ?? -1),
          time,
          terrain.world.width,
        );
      const flanking =
        unit.raid?.phase === "outward" || unit.raid?.phase === "bypass";
      const raidKind = bySquad.get(squad?.order?.targetSquad ?? -1)?.squad.kind;
      if (unit.raid?.phase === "reform" && time < (unit.raid.reformUntil ?? 0)) {
        unit.stuck = undefined;
        continue;
      }
      const support =
        !unit.hero && !unit.regimentId
          ? unit.kind === "archer"
            ? rangedSupport.get(unit.squad)
            : unit.kind === "spearman"
              ? pikeSupport.get(unit.squad)
              : undefined
          : undefined;
      const rawSlot: Point = unit.hero
        ? heroAnchor
        : {
            x: (support?.x ?? squad.x) + unit.slotX,
            y: (support?.y ?? squad.y) + unit.slotY,
          };
      const slot =
        unit.hero || !constrained
          ? terrain.slot(rawSlot, unit.stats.radius)
          : terrain.formationSlot(
              rawSlot,
              unit.slotX,
              clearances.get(unit.squad)!,
              unit.stats.radius,
            );
      const sharedPath = sharedPaths?.get(unit.squad);
      const marchSlot = sharedPath && !terrain.canMove(unit, slot, unit.stats.radius)
        ? terrain.navigation.waypoint(unit, sharedPath, unit.stats.radius) : slot;
      const range = terrain.attackRange(unit);
      if (rules.rangedLine && unit.kind === "archer") {
        if (unit.attackAt >= 0) continue;
        const lock = store.get(unit.target);
        const target = lock && canStrike(unit, lock, terrain, range) ? lock :
          nearestAttackTarget(unit, terrain, index, range);
        const rank = ranks?.get(unit.id);
        const shift = rank && target && unit.target===target.id && time+dt<unit.cooldown;
        index.changeTarget(unit, target?.id ?? -1);
        if (target) {
          if (shift && pressureLegClear(unit,unit,rank,terrain,index,B.softCollision)) {
            unit.movementIntent = "repositioning";
            advance(unit,rank,unit.stats.speed,dt,terrain,index,time,false,undefined,false,true,true);
          }
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
          unit.stuck = unit.avoidance = undefined;
          continue;
        }
        const foe = bySquad.get(command?.targetSquad ?? -1);
        if (!foe) continue;
        // Bridge a short pause between volleys, never a full march.
        if (rules.soldierAI?.bowApproach && firing && !constrained && !unit.garrison) {
          const active = firing.has(unit.squad);
          if (active || (bowTrail && bowTrail.quiet < 2)) {
            const trail = bowTrail ?? { points: [], quiet: 0 };
            trail.quiet = active ? 0 : trail.quiet + 1;
            if (trail.points.length >= 12) trail.points.shift();
            trail.points.push({ x: unit.x, y: unit.y });
            unit.bowTrail = trail;
          }
        }
        if (firing && !firing.has(unit.squad)) {
          unit.movementIntent = "marching";
          advance(unit, marchSlot, unit.stats.speed, dt, terrain, index, time, constrained, undefined,
            false, !constrained);
          continue;
        }
        const dx = foe.x - unit.x, dy = foe.y - unit.y;
        const improves = (p: Point) => (p.x - unit.x) * dx + (p.y - unit.y) * dy > 0;
        const routed = !!sharedPath && !terrain.canMove(unit, slot, unit.stats.radius);
        const following = (routed || improves(marchSlot)) &&
          Math.hypot(unit.x - marchSlot.x, unit.y - marchSlot.y) > B.slotArrival;
        const gap = gaps?.get(unit.id);
        if (gap && unit.bowTrail) unit.bowTrail.gap = gap;
        const goal = gap ?? rank ?? (following ? marchSlot : firingApproach(unit, foe, command?.center ?? squad, terrain,
          index, B.softCollision, rules.rangedLine));
        if (goal) {
          unit.movementIntent = "marching";
          // Once the front fires, avoid a second steering pass around allies
          // that reverses an already clear firing step or a short slot move.
          const closing=!!rules.soldierAI?.steadyCourse && !!firing?.has(unit.squad) && !routed && !unit.garrison;
          advance(unit, goal, unit.stats.speed, dt, terrain, index, time, true, undefined,
            false, closing, true, previousTravel);
        }
        continue;
      }
      if (
        ((decisions?.due("targeting") ?? true) &&
          time >= unit.thinkAt &&
          (unit.attackAt < 0 || (store.get(unit.attackTarget)?.hp ?? 0) <= 0)) ||
        (unit.target >= 0 && (store.get(unit.target)?.hp ?? 0) <= 0)
      ) {
        decisions?.record("targeting");
        let nearby;
        const locked = store.get(unit.target);
        const searchRange = raidGoal
          ? B.raidEngage
          : unit.kind === "archer"
            ? range
            : B.localEngage;
        const lockedDistance =
          locked && locked.hp > 0
            ? Math.hypot(locked.x - unit.x, locked.y - unit.y)
            : Infinity;
        const shootingTarget =
          !strictEngagement && unit.kind === "archer" &&
          lockedDistance > range + (locked?.stats.radius ?? 0)
            ? index.nearest(unit, range)
            : undefined;
        const contact =
          unit.kind !== "archer"
            ? index.nearest(unit, range + B.steeringQueryPadding)
            : undefined;
        const inContact =
          contact &&
          Math.hypot(contact.x - unit.x, contact.y - unit.y) <=
            (raidGoal
              ? unit.stats.radius + contact.stats.radius + B.steeringClearance
              : range + contact.stats.radius + B.steeringClearance);
        const attackCandidate = strictEngagement
          ? locked && canStrike(unit, locked, terrain, range) ? locked : nearestAttackTarget(unit, terrain, index, range)
          : undefined;
        if (attackCandidate) {
          nearby = attackCandidate;
        } else if (
          locked &&
          locked.hp > 0 &&
          (!strictEngagement || (unit.kind !== "archer" && terrain.canAttack(unit, locked, false))) &&
          (lockedDistance <= range + locked.stats.radius ||
            (unit.kind !== "archer" &&
              lockedDistance <=
                range + locked.stats.radius + B.meleeImpactTolerance &&
              (!contact ||
                contact.id === locked.id ||
                Math.hypot(contact.x - unit.x, contact.y - unit.y) >
                  unit.stats.radius +
                    contact.stats.radius +
                    B.steeringClearance)))
        ) {
          nearby = locked;
        } else if (inContact && (!strictEngagement || terrain.canAttack(unit, contact, false))) {
          // A physical screen must be fought, not ignored for a target behind it.
          nearby = contact;
        } else if (shootingTarget && !strictEngagement) {
          nearby = shootingTarget;
        } else if (
          locked &&
          locked.hp > 0 &&
          ((unit.stuck?.attempts ?? 0) < B.stuckMaxAttempts ||
            time < (unit.targetHeldUntil ?? 0)) &&
          lockedDistance <= searchRange * B.targetRetention &&
          (raidGoal
            ? !flanking && locked.kind === raidKind
            : unit.kind === "archer" ? !strictEngagement :
              Math.hypot(locked.x - slot.x, locked.y - slot.y) < B.slotLeash
          )
        ) {
          nearby = locked;
        } else if (raidGoal) {
          nearby = !flanking
            ? index.nearest(unit, B.raidEngage, false, raidKind)
            : undefined;
        } else {
          nearby =
            unit.kind === "archer"
              ? shootingTarget
              : localMeleeTarget(unit, slot, index, terrain);
          if (
            nearby &&
            unit.kind !== "archer" &&
            Math.hypot(nearby.x - slot.x, nearby.y - slot.y) > B.slotLeash
          )
            nearby = undefined;
        }
        if (unit.target !== (nearby?.id ?? -1))
          unit.targetHeldUntil = time + A.targetHoldSeconds;
        index.changeTarget(unit, nearby?.id ?? -1);
        unit.thinkAt = time + B.thinkInterval;
      }
      const target = store.get(unit.target);
      if (unit.attackAt >= 0 && (store.get(unit.attackTarget)?.hp ?? 0) <= 0) {
        unit.attackAt = -1;
        unit.attackTarget = -1;
        unit.attackStarted = -1;
      }
      if (unit.kind === "archer") {
        const retreat = rangedRetreat(
          unit,
          slot,
          index,
          store,
          time,
          terrain.attackRange(unit) / unit.stats.range,
        );
        if (retreat) {
          unit.movementIntent = "repositioning";
          if (retreat !== unit)
            advance(
              unit,
              retreat,
              unit.stats.speed * B.retreatSpeedScale,
              dt,
              terrain,
              index,
              time,
              false,
              store.get(unit.ranged!.threat),
            );
          continue;
        }
      }
      if (unit.attackAt >= 0) {
        unit.stuck = undefined;
        continue;
      }
      if (target && target.hp > 0) {
        const distance = Math.hypot(target.x - unit.x, target.y - unit.y);
        const reach = range + target.stats.radius;
        if (distance <= reach && (!strictEngagement || canStrike(unit, target, terrain, range))) {
          // A protected firing rank can close up between shots so it does not strand its rear rows.
          if (
            support &&
            "closing" in support &&
            support.closing &&
            (unit.y - slot.y) * (unit.team === 0 ? 1 : -1) > B.slotResume &&
            time < unit.cooldown
          ) {
            unit.movementIntent = "repositioning";
            advance(unit, slot, unit.stats.speed, dt, terrain, index, time);
            continue;
          }
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
          unit.avoidance = undefined;
          unit.stuck = undefined;
          continue;
        }
        if (
          unit.regimentId &&
          unit.kind === "spearman" &&
          regiments?.commands.get(unit.regimentId)?.bracing
        ) {
          unit.facing = Math.atan2(target.x - unit.x, unit.y - target.y);
          unit.stuck = undefined;
          continue;
        }
        if (
          unit.kind !== "archer" &&
          (!sharedPath || terrain.canAttack(unit, target, false)) &&
          (!regiments ||
            raidGoal ||
            regiments.allowsPursuit(unit, target, slot)) &&
          !flanking &&
          (!isBacklineRaid(squad) || target.kind === raidKind) &&
          (raidGoal ||
            Math.hypot(target.x - slot.x, target.y - slot.y) < B.slotLeash) &&
          (!unit.hero ||
            !escort.length ||
            target.y >= heroAnchor.y - B.heroMaxAheadDistance)
        ) {
          unit.movementIntent = "engaging";
          advance(
            unit,
            meleeApproach(unit, target, range),
            unit.stats.speed,
            dt,
            terrain,
            index,
            time,
            true,
          );
          continue;
        }
      }
      if (raidGoal) {
        unit.movementIntent = "repositioning";
        advance(
          unit,
          sharedPath && !terrain.canMove(unit, raidGoal, unit.stats.radius)
            ? marchSlot : regiments?.regroupGoal(unit, raidGoal, terrain, slot) ?? raidGoal,
          unit.stats.speed,
          dt,
          terrain,
          index,
          time,
          true,
        );
        continue;
      }
      // Only a stalled fallback march can temporarily leave the slot.
      const recovery = unit.mountedTurn?.recovery;
      if (recovery && lastTurn?.recovery && lastTurn.squad === unit.mountedTurn?.squad &&
          unit.chargeGoal && unit.target < 0 && !pursuit && arbiter?.task(unit.id) === "march") {
        const point = recoveryStep(unit, lastTurn.recovery, recovery,
          () => !!index.nearest(unit, B.localEngage),
          p => pressureLegClear(unit, unit, p, terrain, index, B.softCollision));
        if (point) {
          unit.movementIntent = "marching";
          advance(unit, point, unit.stats.speed, dt, terrain, index, time, true, undefined, false, true, false, previousTravel);
          continue;
        }
      }
      const slotDistance = Math.hypot(unit.x - slot.x, unit.y - slot.y);
      if (
        !squad?.advancing &&
        slotDistance < (unit.settling ? B.slotResume : B.slotArrival)
      ) {
        unit.settling = true;
        unit.avoidance = undefined;
        unit.stuck = undefined;
        continue;
      }
      unit.settling = false;
      unit.movementIntent = squad?.advancing ? "marching" : "repositioning";
      // Only the fallback return to a formation slot can be relaxed.
      // Explicit orders, reserved paths and in-range attacks have priority.
      if (rules.soldierAI?.forwardTransit && unit.mountedTurn && !line && !pursuit)
        unit.mountedTurn.returning = true;
      advance(unit, marchSlot, unit.stats.speed, dt, terrain, index, time);
    }
  }

  function teamCenter(
    squads: readonly Squad[],
    store: SoldierStore,
    team: Team,
  ): { x: number; y: number } | null {
    let x = 0,
      y = 0,
      count = 0;
    for (const squad of squads) {
      if (squad.team !== team) continue;
      const alive = squad.members.reduce(
        (n, id) => n + Number(store.require(id).hp > 0),
        0,
      );
      x += squad.x * alive;
      y += squad.y * alive;
      count += alive;
    }
    return count ? { x: x / count, y: y / count } : null;
  }

  return { moveArmy, createArbiter: () => rules.soldierAI?.arbitration ? new MovementArbiter(rules.soldierAI.battleRecovery?new BattleRecovery(rules.soldierAI.mountedRecovery,rules.soldierAI.coordinatedPursuit):undefined) : undefined,
    createContactLine: () => experimentalFrontage ?
    new EffectiveFrontage(B.softCollision, pressure, twoRanks, contactWrap, rules.sharedFrontage, rules.dynamicFrontage,
      rules.meleeBehaviors, rules.cavalryTrial?.stableMeleeRoute, rules.soldierAI) : rules.frontline ?
    new ContactLine(B.meleeHoldRange, rules.frontline !== "v1", rules.frontline === "v3") : undefined };
}
