import { describe, expect, it } from "vitest";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { chargeRules as R } from "../src/expedition/data/combat-rules";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { CombatSystem } from "../src/expedition/battle/combat";
import { BattleEvents } from "../src/expedition/battle/events";
import {
  isBracedAgainst,
  isControlled,
  stagger,
} from "../src/expedition/battle/charge";
import { displaceFrom, settleMotion } from "../src/expedition/battle/motion";
import { resolveCollisions } from "../src/expedition/battle/collision";
import { TrialSession } from "../src/expedition/trials/session";
import { BattleClock } from "../src/expedition/app/battle-clock";
import {
  locateSquads,
  planSquadRoutes,
  riderDestination,
} from "../src/expedition/battle/squad-tactics";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";

function scene(terrain = new BattleTerrain("plains")) {
  const store = new SoldierStore(),
    index = new SpatialIndex();
  const rider = store.add("cavalry", 0, 480, 650);
  const target = store.add("infantry", 1, 480, 630);
  rider.target = target.id;
  for (const unit of store.units) unit.cooldown = 100;
  const combat = new CombatSystem(store, index, terrain, "warrior");
  return { store, index, terrain, rider, target, combat };
}
function impact(s: ReturnType<typeof scene>, time = 1) {
  s.rider.attackAt = time;
  s.rider.attackTarget = s.target.id;
  s.index.rebuild(s.store.units);
  s.combat.tick(time);
}
function travel(
  s: ReturnType<typeof scene>,
  dx: number,
  dy: number,
  time: number,
) {
  const unit = s.rider;
  unit.prevX = unit.x;
  unit.prevY = unit.y;
  unit.x += dx;
  unit.y += dy;
  unit.intendedTravel = { x: dx, y: dy };
  unit.moving = true;
  settleMotion(s.store.units, s.terrain, 1 / B.hz, time, s.combat.journal);
}

describe("Step 4 real cavalry impacts and bounded control", () => {
  it("hits at most three forward physical enemies once, with bounded secondary damage", () => {
    const s = scene();
    const near = s.store.add("infantry", 1, 468, 628);
    const secondary = s.store.add("infantry", 1, 492, 628);
    const extra = s.store.add("infantry", 1, 480, 617);
    const behind = s.store.add("infantry", 1, 480, 672);
    s.rider.chargeDistance = B.chargeRunup;
    impact(s);
    const damage = s.combat.journal.gameplay.filter((e) => e.type === "damage");
    expect(damage).toHaveLength(3);
    expect(new Set(damage.map((e) => e.targetId)).size).toBe(3);
    expect(s.target.stats.hp - s.target.hp).toBeCloseTo(
      17 * B.chargeMultiplier * (1 - s.target.stats.armor),
    );
    expect(near.stats.hp - near.hp).toBeLessThan(
      17 * B.chargeMultiplier * R.secondaryDamage,
    );
    expect(secondary.hp).toBeLessThan(secondary.stats.hp);
    expect(extra.hp).toBe(extra.stats.hp);
    expect(behind.hp).toBe(behind.stats.hp);
    expect(s.rider.chargeDistance).toBe(0);
    expect(s.rider.chargeReadyAt).toBe(1 + B.chargeCooldown);
    expect(
      s.combat.journal.gameplay.filter((e) => e.type === "chargeImpact"),
    ).toHaveLength(1);
    impact(s, 1.1);
    expect(
      s.combat.journal.gameplay.filter((e) => e.type === "chargeImpact"),
    ).toHaveLength(1);
  });
  it.each(["no runup", "cooldown", "mud"])(
    "rejects an impact with %s",
    (reason) => {
      const s = scene(
        reason === "mud" ? new BattleTerrain("swamp") : undefined,
      );
      s.rider.chargeDistance =
        reason === "no runup" ? B.chargeRunup - 1 : B.chargeRunup;
      s.rider.chargeReadyAt = reason === "cooldown" ? 10 : 0;
      impact(s);
      expect(
        s.combat.journal.gameplay.some((e) => e.type === "chargeImpact"),
      ).toBe(false);
      expect(s.target.stats.hp - s.target.hp).toBeCloseTo(
        s.rider.stats.damage * (1 - s.target.stats.armor),
      );
    },
  );
  it("does not count a large turn, a long stop, mud or external knockback as a continuous runup", () => {
    const s = scene();
    for (let i = 0; i < 15; i++) travel(s, 0, -3.8, i / B.hz);
    expect(s.rider.chargeDistance).toBeCloseTo(57);
    travel(s, 3.8, 0, 0.8);
    expect(s.rider.chargeDistance).toBeCloseTo(3.8);
    for (let i = 0; i < 12; i++) travel(s, 0, 0, 1 + i / B.hz);
    expect(s.rider.chargeDistance).toBe(0);
    for (let i = 0; i < 20; i++) travel(s, 0, -3.8, 2 + i / B.hz);
    expect(
      s.combat.journal.gameplay.filter((e) => e.type === "chargeReady"),
    ).toHaveLength(1);
    displaceFrom(s.target, s.rider, 5, s.terrain);
    expect(s.rider.chargeDistance).toBe(0);
    const mud = scene(new BattleTerrain("swamp"));
    travel(mud, 0, -3.8, 0);
    expect(mud.rider.chargeDistance).toBe(0);
  });
  it("bounds knockback against walls and living neighbours", () => {
    const s = scene(new BattleTerrain("bridge"));
    s.target.x = 480;
    s.target.y = 560;
    s.rider.x = 500;
    s.rider.y = 560;
    const moved = displaceFrom(s.rider, s.target, 500, s.terrain);
    expect(moved).toBeLessThan(90);
    expect(s.terrain.isFree(s.target, s.target.stats.radius)).toBe(true);
    const open = scene();
    const blocker = open.store.add("infantry", 1, 480, 617);
    open.index.rebuild(open.store.units);
    displaceFrom(open.rider, open.target, 20, open.terrain, open.index);
    expect(
      Math.hypot(open.target.x - blocker.x, open.target.y - blocker.y),
    ).toBeGreaterThanOrEqual(
      (open.target.stats.radius + blocker.stats.radius) * B.softCollision -
        B.arrivalEpsilon,
    );
  });
  it("does not stack stagger or refresh it inside the immunity interval", () => {
    const s = scene();
    s.target.attackAt = 2;
    expect(
      stagger(s.rider, s.target, R.staggerSeconds, 1, s.combat.journal),
    ).toBe(true);
    const until = s.target.control!.untilTick;
    expect(
      stagger(s.rider, s.target, R.staggerSeconds, 1.1, s.combat.journal),
    ).toBe(false);
    expect(s.target.control!.untilTick).toBe(until);
    expect(s.target.attackAt).toBe(-1);
    expect(isControlled(s.target, 1.1)).toBe(true);
    expect(isControlled(s.target, 1.3)).toBe(false);
    expect(
      stagger(s.rider, s.target, R.staggerSeconds, 2.5, s.combat.journal),
    ).toBe(true);
  });
  it("caps control duration and resumes real movement after expiry", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const unit = battle.store.units.find((u) => u.team === 0 && !u.hero)!;
    const source = battle.store.units.find((u) => u.team === 1)!;
    expect(stagger(source, unit, 100, 0, battle.events)).toBe(true);
    expect(unit.control!.untilTick).toBe(Math.ceil(R.maxControlSeconds * B.hz));
    const start = { x: unit.x, y: unit.y };
    for (let i = 0; i < 4; i++) battle.step();
    expect(Math.hypot(unit.x - start.x, unit.y - start.y)).toBeLessThan(1);
    for (let i = 0; i < 16; i++) battle.step();
    expect(Math.hypot(unit.x - start.x, unit.y - start.y)).toBeGreaterThan(10);
    expect(isControlled(unit, battle.time)).toBe(false);
    expect(stagger(source, unit, Infinity, battle.time, battle.events)).toBe(
      false,
    );
  });
  it("requires stationary preparation, distance and facing to brace", () => {
    const s = scene();
    const pike = s.store.add("spearman", 1, 480, 630);
    expect(isBracedAgainst(pike, s.rider, 1)).toBe(false);
    pike.brace = { heading: pike.heading, readyAt: 1.35 };
    expect(isBracedAgainst(pike, s.rider, 1)).toBe(false);
    expect(isBracedAgainst(pike, s.rider, 1.35)).toBe(true);
    pike.moving = true;
    expect(isBracedAgainst(pike, s.rider, 1.35)).toBe(false);
    pike.moving = false;
    s.rider.x = 500;
    s.rider.y = 630;
    expect(isBracedAgainst(pike, s.rider, 1.35)).toBe(false);
    s.rider.y = 610;
    expect(isBracedAgainst(pike, s.rider, 1.35)).toBe(false);
    s.rider.x = 480;
    s.rider.y = 660;
    expect(isBracedAgainst(pike, s.rider, 1.35)).toBe(false);
  });
  it("resets pike preparation after movement and a substantial turn", () => {
    const s = scene();
    const pike = s.store.add("spearman", 1, 480, 600);
    settleMotion(s.store.units, s.terrain, 0.05, 1);
    expect(pike.brace!.readyAt).toBeCloseTo(1 + R.pikePrepareSeconds);
    pike.prevY = pike.y;
    pike.prevX = pike.x;
    pike.y += 2;
    pike.moving = true;
    pike.intendedTravel = { x: 0, y: 2 };
    settleMotion(s.store.units, s.terrain, 0.05, 2);
    expect(pike.brace!.readyAt).toBeCloseTo(2 + R.pikePrepareSeconds);
    pike.prevY = pike.y;
    pike.intendedTravel = { x: 0, y: 0 };
    pike.facing = 0;
    settleMotion(s.store.units, s.terrain, 0.05, 3);
    settleMotion(s.store.units, s.terrain, 0.05, 3.05);
    expect(pike.brace!.readyAt).toBeGreaterThan(3);
  });
  it("makes the same prepared pike group stop frontal riders but not side/back charges", () => {
    const outcomes = [0, Math.PI / 2, Math.PI].map((angle) => {
      const store = new SoldierStore(),
        index = new SpatialIndex(),
        terrain = new BattleTerrain("plains");
      const events = new BattleEvents(`angle-${angle}`);
      const combat = new CombatSystem(
        store,
        index,
        terrain,
        "warrior",
        undefined,
        events,
      );
      const riders = [];
      for (let i = 0; i < 4; i++) {
        const x = 300 + i * 90,
          y = 550;
        const pike = store.add("spearman", 1, x, y);
        const rider = store.add(
          "cavalry",
          0,
          x + Math.sin(angle) * 20,
          y + Math.cos(angle) * 20,
        );
        pike.heading = Math.PI;
        pike.brace = { heading: Math.PI, readyAt: 0 };
        rider.heading = -angle;
        rider.chargeDistance = B.chargeRunup;
        rider.attackAt = 1;
        rider.attackTarget = pike.id;
        pike.cooldown = 100;
        riders.push(rider);
      }
      index.rebuild(store.units);
      combat.tick(1);
      const first = events.gameplay.filter(
        (e) => e.type === "chargeImpact",
      ).length;
      // The defenders still deal their normal damage; no invulnerability or zero-damage enemy.
      for (let i = 0; i < 4; i++) {
        const pike = store.units[i * 2];
        pike.attackAt = 1.5;
        pike.attackTarget = riders[i].id;
        pike.cooldown = 0;
        pike.target = riders[i].id;
      }
      combat.tick(1.5);
      combat.tick(1.85);
      return {
        impacts: first,
        alive: riders.filter((u) => u.hp > 0).length,
        hp: riders.reduce((sum, u) => sum + u.hp, 0),
        stops: events.gameplay.filter((e) => e.type === "chargeBlocked").length,
      };
    });
    expect(outcomes[0].stops).toBe(4);
    expect(outcomes[0].impacts).toBeLessThan(outcomes[1].impacts);
    expect(outcomes[0].hp).toBeLessThan(outcomes[1].hp);
    expect(outcomes[0].alive).toBeLessThan(outcomes[1].alive);
    expect(outcomes[1].stops).toBe(0);
    expect(outcomes[2].stops).toBe(0);
  });
  it("does not teleport or overlap bodies during impact resolution", () => {
    const s = scene();
    s.rider.chargeDistance = B.chargeRunup;
    impact(s);
    resolveCollisions(s.store, s.index, s.terrain);
    expect(
      Math.hypot(s.rider.x - s.target.x, s.rider.y - s.target.y),
    ).toBeGreaterThanOrEqual(
      s.rider.stats.radius + s.target.stats.radius - 0.1,
    );
    expect(Math.hypot(s.rider.x - 480, s.rider.y - 650)).toBeLessThanOrEqual(
      B.chargeKnockback,
    );
  });
  it("respects short reformation instead of immediately chasing another target", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 1));
    battle.step();
    const rider = battle.store.units.find(
      (u) => u.team === 0 && u.kind === "cavalry",
    )!;
    rider.raid!.phase = "reform";
    rider.raid!.reformUntil = battle.time + R.reformSeconds;
    const start = { x: rider.x, y: rider.y };
    for (let i = 0; i < 5; i++) battle.step();
    expect(Math.hypot(rider.x - start.x, rider.y - start.y)).toBeLessThan(1);
    for (let i = 0; i < 20; i++) battle.step();
    expect(Math.hypot(rider.x - start.x, rider.y - start.y)).toBeGreaterThan(
      10,
    );
  });
  it("keeps independent rider phases when the leader stalls and follows the live target", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 12345));
    const positions = locateSquads(battle.squads, battle.store);
    planSquadRoutes(positions, battle.terrain, 0);
    const squad = battle.squads.find(
      (s) => s.team === 0 && s.kind === "cavalry",
    )!;
    const target = positions.find(
      (p) => p.squad.id === squad.order!.targetSquad,
    )!;
    const [leader, follower] = squad.members.map((id) =>
      battle.store.require(id),
    );
    leader.x = B.width / 2;
    follower.x = squad.order!.laneX + follower.slotX;
    follower.y = (target.top + target.bottom) / 2 + follower.slotY;
    riderDestination(leader, squad, target, 0);
    const goal = riderDestination(follower, squad, target, 0)!;
    const oldX = goal.x;
    expect(leader.raid!.phase).toBe("outward");
    expect(follower.raid!.phase).toBe("runup");
    expect(goal).toBeOneOf(target.living);
    const side = squad.order!.side;
    for (const enemy of target.living) enemy.x += 25;
    target.left += 25;
    target.right += 25;
    target.x += 25;
    const updated = riderDestination(follower, squad, target, 0.5)!;
    expect(updated.x).toBeGreaterThan(oldX);
    planSquadRoutes(positions, battle.terrain, 0.5);
    expect(squad.order!.side).toBe(side);
  });
  it("replans a long-invalid route only after its timeout, without resetting an engaged rider", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 1));
    const positions = locateSquads(battle.squads, battle.store);
    planSquadRoutes(positions, battle.terrain, 0);
    const squad = battle.squads.find(
      (s) => s.team === 0 && s.kind === "cavalry",
    )!;
    const [moving, engaged] = squad.members.map((id) =>
      battle.store.require(id),
    );
    moving.raid = { targetSquad: squad.order!.targetSquad, phase: "bypass" };
    engaged.raid = { targetSquad: squad.order!.targetSquad, phase: "engaged" };
    const side = squad.order!.side;
    planSquadRoutes(positions, battle.terrain, R.raidReplanSeconds - 0.1);
    expect(squad.order!.side).toBe(side);
    planSquadRoutes(positions, battle.terrain, R.raidReplanSeconds + 0.1);
    expect(squad.order!.side).toBe(-side);
    expect(moving.raid).toBeUndefined();
    expect(engaged.raid!.phase).toBe("engaged");
  });
});

describe("Step 4 natural battle acceptance", () => {
  it("intercepts actual moving cavalry at a defended bridge without removing collision or enemy AI", () => {
    const battle = new BattleEngine({
      ...trialSetup("C", "warrior", 1),
      roster: Array.from({ length: 16 }, (_, id) => ({
        id,
        kind: "cavalry",
        wounded: false,
      })),
      enemies: [{ kind: "spearman", count: 16 }],
      terrain: "bridge",
    });
    // Controlled opening placement, before tick 1; all subsequent movement, attacks and collisions are real.
    const squad = battle.squads.find((s) => s.team === 0)!;
    squad.x = B.width / 2;
    squad.y = 780;
    for (const id of squad.members) {
      const u = battle.store.require(id);
      u.x = squad.x + u.slotX;
      u.y = squad.y + u.slotY;
      u.prevX = u.x;
      u.prevY = u.y;
    }
    battle.hero.x = 700;
    battle.hero.y = 950;
    for (let tick = 0; tick < B.hz * 35 && !battle.result; tick++)
      battle.step();
    expect(
      battle.statistics.cavalry[0].bracedStops,
      JSON.stringify(battle.statistics.cavalry),
    ).toBeGreaterThan(0);
  });
  it("B: at least 25% of 16 real riders damage moving archers within 20 seconds behind a fighting screen", () => {
    const trial = new TrialSession({
      trialId: "B",
      hero: "warrior",
      seed: 12345,
    });
    const battle = trial.engine!;
    const archers = battle.store.units.filter(
      (u) => u.team === 1 && u.kind === "archer",
    );
    const start = archers.map((u) => ({ x: u.x, y: u.y }));
    for (let i = 0; i < B.hz * 20 && !battle.result; i++) trial.step();
    const metrics = trial.snapshot().metrics!;
    expect(
      metrics.cavalryHittingArchersBy20Seconds,
      JSON.stringify(metrics.cavalry),
    ).toBeGreaterThanOrEqual(4);
    expect(
      archers.some(
        (u, i) => Math.hypot(u.x - start[i].x, u.y - start[i].y) > 20,
      ),
    ).toBe(true);
    expect(
      metrics.kinds.find((r) => r.team === 1 && r.kind === "infantry")!.taken,
    ).toBeGreaterThan(0);
    expect(
      metrics.kinds.find((r) => r.team === 0 && r.kind === "infantry")!.taken,
    ).toBeGreaterThan(0);
    expect(metrics.enemyArchers.attackWindup).toBeGreaterThan(0);
    expect(metrics.cavalry[0].effectiveImpacts).toBeGreaterThan(0);
    expect(trial.actions).toHaveLength(0);
    expect(battle.store.units).toHaveLength(201);
  });
  it("uses identical real impacts at the same simulation tick for 1/2/4x", () => {
    const results = [1, 2, 4].map((speed) => {
      const session = new TrialSession({
        trialId: "B",
        hero: "warrior",
        seed: 12345,
      });
      const clock = new BattleClock();
      if (speed >= 2) clock.cycleSpeed();
      if (speed === 4) clock.cycleSpeed();
      while (session.tick < B.hz * 20 && !session.engine!.result)
        clock.advance(0.005, () => session.step());
      return session.snapshot();
    });
    expect(results[0].tick).toBe(B.hz * 20);
    expect(results[1].metrics).toEqual(results[0].metrics);
    expect(results[2].metrics).toEqual(results[0].metrics);
  }, 20000);
});
