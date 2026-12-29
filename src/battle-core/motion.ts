import { advanceRunup } from "./soldier-ai/charge-momentum";
import { forwardTravel } from "./soldier-ai/charge-waves";
import type { Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleEvents } from "./events";
import type { createCharge } from "./charge";
import type { BattleRules } from "./rules";
import { angleDelta } from "./movement-policy";

export function createMotion(
  rules: BattleRules,
  charge: ReturnType<typeof createCharge>,
) {
  const { balance: B, charge: R } = rules;
  const { isControlled } = charge;

  function resetChargeDistance(unit: Soldier): void {
    unit.chargeDistance = 0;
    unit.chargeArmed = false;
    unit.chargeHeading = undefined;
    if(rules.soldierAI?.momentumRunup){
      unit.chargeTurn=0;
      unit.chargeAxis=undefined;
    }
    unit.chargeStoppedSeconds = 0;
  }

  function displaceFrom(
    source: Soldier,
    target: Soldier,
    distance: number,
    terrain: BattleTerrain,
    index?: SpatialIndex,
  ): number {
    const dx = target.x - source.x,
      dy = target.y - source.y,
      d = Math.hypot(dx, dy) || 1;
    const x = target.x,
      y = target.y;
    const nearby = index
      ? [
          ...index.nearby(x, y, distance + B.collisionBroadphaseRadius, 0),
          ...index.nearby(x, y, distance + B.collisionBroadphaseRadius, 1),
        ]
      : [];
    for (
      let step = R.displacementStep;
      step <= distance + R.displacementStep;
      step += R.displacementStep
    ) {
      const travel = Math.min(distance, step);
      const point = { x: x + (dx / d) * travel, y: y + (dy / d) * travel };
      if (
        (terrain.traversal?.sweptTerrain && terrain.definition.obstacles.length
          ? !terrain.canMove({ x, y }, point, target.stats.radius)
          : !terrain.isFree(point, target.stats.radius)) ||
        nearby.some(
          (other) =>
            other.id !== target.id &&
            other.hp > 0 &&
            Math.hypot(other.x - point.x, other.y - point.y) <
              (other.team === target.team ? (terrain.friendlyRadius(target) + terrain.friendlyRadius(other)) * B.softCollision
                : target.stats.radius + other.stats.radius) -
                B.arrivalEpsilon,
        )
      )
        break;
      target.x = point.x;
      target.y = point.y;
      if (travel === distance) break;
    }
    const moved = Math.hypot(target.x - x, target.y - y);
    if (target.kind === "cavalry" && moved >= R.interruptKnockback) {
      resetChargeDistance(target);
      if(rules.soldierAI?.chargeWaves){
        target.coast=undefined;
        const axis=target.followThrough?.heading;
        if(!rules.soldierAI.momentumControl || axis===undefined ||
            (target.x-x)*Math.sin(axis)-(target.y-y)*Math.cos(axis)<=-R.interruptKnockback)
          target.followThrough=undefined;
      }
    }
    return moved;
  }

  /** Animation and charge use resolved travel, never an intention rejected by collisions. */
  function settleMotion(
    units: readonly Soldier[],
    terrain: BattleTerrain,
    dt: number,
    time = 0,
    events?: BattleEvents,
  ): void {
    for (const u of units) {
      if (u.hp <= 0) continue;
      const dx = u.x - u.prevX,
        dy = u.y - u.prevY;
      const intended = u.intendedTravel;
      const intentDistance = intended
        ? Math.hypot(intended.x, intended.y)
        : Math.hypot(dx, dy);
      const distance = intended
        ? Math.min(
            intentDistance,
            Math.max(
              0,
              (dx * intended.x + dy * intended.y) / (intentDistance || 1),
            ),
          )
        : intentDistance;
      u.moving = u.moving && distance >= B.motionThreshold;
      if (u.moving) {
        if (rules.frontline === "pressure" || rules.frontline === "two-rank" || rules.frontline === "contact-wrap")
          u.walkDistance = (u.walkDistance ?? 0) + distance;
        u.facing = Math.atan2(intended?.x ?? dx, -(intended?.y ?? dy));
      }
      const repeat=rules.soldierAI?.chargeWaves && u.kind==="cavalry" && u.chargeSpent;
      if (u.kind === "cavalry" && (!rules.cavalryTrial || !u.chargeSpent || repeat)) {
        const credit=repeat ? forwardTravel(u,distance,rules,dt) : distance;
        const surface = terrain.sample(u.x, u.y).charge;
        if(rules.soldierAI?.momentumRunup){
          if(!surface || isControlled(u,time) || u.coastingStep || u.coast || u.followThrough ||
              u.recharge || terrain.passages?.squads.has(u.squad))resetChargeDistance(u);
          else if(advanceRunup(u,credit,rules,dt))
            events?.publish({type:"chargeReady",amount:u.chargeDistance,team:u.team},time,u.id,null,u);
        } else if (!surface || isControlled(u, time) || (repeat && (u.coastingStep || u.followThrough ||
          terrain.passages?.squads.has(u.squad) || (u.moving && credit<B.motionThreshold)))) resetChargeDistance(u);
        else if (u.moving) {
          const heading = u.facing!;
          const turn =
            u.chargeHeading === undefined
              ? 0
              : Math.abs(
                  Math.atan2(
                    Math.sin(heading - u.chargeHeading),
                    Math.cos(heading - u.chargeHeading),
                  ),
                );
          if (turn > R.maxTurn) resetChargeDistance(u);
          u.chargeHeading ??= heading;
          u.chargeStoppedSeconds = 0;
          u.chargeDistance = Math.min(B.chargeRunup, u.chargeDistance + credit);
          if (
            !u.chargeArmed &&
            u.chargeDistance >= B.chargeRunup &&
            (rules.soldierAI?.chargeWaves || time >= u.chargeReadyAt)
          ) {
            u.chargeArmed = true;
            events?.publish(
              { type: "chargeReady", amount: u.chargeDistance, team: u.team },
              time,
              u.id,
              null,
              u,
            );
          }
        } else {
          u.chargeStoppedSeconds = (u.chargeStoppedSeconds ?? 0) + dt;
          if (u.chargeStoppedSeconds >= R.stoppedResetSeconds)
            resetChargeDistance(u);
        }
      }
      if (u.facing !== undefined) {
        const delta = angleDelta(u.facing, u.heading);
        // Only ordinary post-contact steering gets the full base yaw rate.
        const rolling = u.mountedTurn?.active;
        const turn = B.facingTurnRate * dt * (rolling ? 1 : terrain.traversal?.turnScale[u.kind] ?? 1);
        u.heading += Math.max(-turn, Math.min(turn, delta));
      }
      if (u.kind === "spearman") {
        const turn = u.brace
          ? Math.abs(
              Math.atan2(
                Math.sin(u.heading - u.brace.heading),
                Math.cos(u.heading - u.brace.heading),
              ),
            )
          : Infinity;
        if (
          u.moving ||
          Math.hypot(dx, dy) > R.pikeMoveReset ||
          turn > R.pikeTurnReset ||
          isControlled(u, time)
        )
          u.brace = { heading: u.heading, readyAt: time + R.pikePrepareSeconds };
      }
    }
  }

  return { resetChargeDistance, displaceFrom, settleMotion };
}
