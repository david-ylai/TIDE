import type { Soldier } from "./domain";
import type { BattleEvents } from "./events";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { createTiming } from "./timing";
import type { BattleRules } from "./rules";

export function createCharge(
  rules: BattleRules,
  timing: ReturnType<typeof createTiming>,
) {
  const { balance: B, charge: R } = rules;
  const { dueTick, tickAtTime } = timing;

  function isControlled(unit: Soldier, time: number): boolean {
    return (unit.control?.untilTick ?? 0) > tickAtTime(time);
  }

  function stagger(
    source: Soldier,
    target: Soldier,
    seconds: number,
    time: number,
    events: BattleEvents,
    exactTicks?: number,
  ): boolean {
    const tick = tickAtTime(time);
    if (
      target.hp <= 0 ||
      !Number.isFinite(seconds) ||
      seconds <= 0 ||
      tick < (target.control?.immuneUntilTick ?? 0)
    )
      return false;
    const duration = Math.min(seconds, R.maxControlSeconds);
    target.control = {
      untilTick: exactTicks === undefined ? dueTick(time + duration, time) : tick + exactTicks,
      immuneUntilTick: dueTick(time + duration + R.staggerImmunitySeconds, time),
    };
    target.attackAt = -1;
    target.moving = false;
    events.publish(
      { type: "controlApplied", amount: duration, team: target.team },
      time,
      source.id,
      target.id,
      target,
    );
    return true;
  }

  function isBracedAgainst(
    pike: Soldier,
    rider: Soldier,
    time = 0,
    extension = 0,
  ): boolean {
    if (
      pike.kind !== "spearman" ||
      pike.hp <= 0 ||
      pike.moving ||
      !pike.brace ||
      time + (rules.soldierAI?.pikeInterception?1e-9:0) < pike.brace.readyAt ||
      isControlled(pike, time)
    )
      return false;
    const dx = rider.x - pike.x,
      dy = rider.y - pike.y;
    const distance = Math.hypot(dx, dy);
    return (
      distance <= B.pikeStopDistance + extension &&
      distance > 0 &&
      (Math.sin(pike.heading) * dx - Math.cos(pike.heading) * dy) / distance >
        B.pikeFrontalDot
    );
  }

  function canCharge(
    unit: Soldier,
    time: number,
    terrain: BattleTerrain,
  ): boolean {
    return (
      unit.kind === "cavalry" &&
      (!rules.cavalryTrial || (!unit.chargeSpent || !!rules.soldierAI?.chargeWaves && !!unit.chargeArmed) && !terrain.passages?.squads.has(unit.squad)) &&
      unit.hp > 0 &&
      (!!rules.soldierAI?.chargeWaves || time >= unit.chargeReadyAt) &&
      unit.chargeDistance >= B.chargeRunup &&
      !isControlled(unit, time) &&
      terrain.sample(unit.x, unit.y).charge
    );
  }

  function closeForCharge(unit: Soldier, target: Soldier): boolean {
    return !rules.cavalryTrial ||
      Math.hypot(unit.x - target.x, unit.y - target.y) <= unit.stats.radius + target.stats.radius + rules.cavalryTrial.contactMargin;
  }

  function chargeTargets(
    rider: Soldier,
    primary: Soldier,
    index: SpatialIndex,
    terrain: BattleTerrain,
    options?: { radius: number; targets: number },
  ): Soldier[] {
    const reach = Math.max(
      options?.radius ?? R.splashReach,
      rider.stats.range + B.meleeImpactTolerance,
    );
    const forward = (unit: Soldier) => {
      const dx = unit.x - rider.x,
        dy = unit.y - rider.y;
      const distance = Math.hypot(dx, dy);
      const waypoint = terrain.waypoint(rider, unit, rider.stats.radius);
      return (
        unit.hp > 0 &&
        unit.team !== rider.team &&
        terrain.canAttack(rider, unit, false) &&
        distance > 0 &&
        distance <= reach + unit.stats.radius &&
        (Math.sin(rider.heading) * dx - Math.cos(rider.heading) * dy) /
          distance >=
          R.frontalDot &&
        Math.hypot(waypoint.x - unit.x, waypoint.y - unit.y) < B.arrivalEpsilon
      );
    };
    if (!forward(primary) || !closeForCharge(rider, primary)) return [];
    if (rules.cavalryTrial) return [primary];
    const others = index
      .nearby(rider.x, rider.y, reach, rider.team === 0 ? 1 : 0)
      .filter((u) => u.id !== primary.id && forward(u))
      .sort(
        (a, b) =>
          Math.hypot(a.x - rider.x, a.y - rider.y) -
            Math.hypot(b.x - rider.x, b.y - rider.y) || a.id - b.id,
      );
    return [primary, ...others.slice(0, (options?.targets ?? R.maxTargets) - 1)];
  }

  function finishRaidImpact(unit: Soldier, time: number): void {
    if (unit.raid) {
      unit.raid.phase = "reform";
      unit.raid.reformUntil = time + R.reformSeconds;
    }
  }

  return { isControlled, stagger, isBracedAgainst, canCharge, closeForCharge, chargeTargets, finishRaidImpact };
}
