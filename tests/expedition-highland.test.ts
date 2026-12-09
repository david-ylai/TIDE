import { describe, it, expect } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { TerrainNavigation } from "../src/expedition/battle/terrain-navigation";
import {
  planHighlandRoutes,
  highlandIntent,
} from "../src/expedition/battle/highland-tactics";
import { locateSquads } from "../src/expedition/battle/squad-tactics";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
} from "../src/expedition/campaign/progress";
import { initialiseRegiments } from "../src/expedition/campaign/regiments";
import { battlefields } from "../src/expedition/data/battlefields";
import { highlands, type HighlandId } from "../src/expedition/data/highlands";
import type {
  UnitKind,
  Deployment,
  BattleSetup,
} from "../src/expedition/model";

function scenario(
  groups: Deployment[],
  highlandId: HighlandId = "twin-rear",
  enemy = 100,
  upgrades: BattleSetup["runUpgrades"] = {},
) {
  const r = newRegimentRun(newProgress().profile, "warrior", "assault");
  r.stage = 14;
  r.regiments = undefined;
  r.roster = groups.flatMap((g) =>
    Array.from({ length: g.count }, () => ({
      id: 0,
      kind: g.kind,
      wounded: false,
    })),
  );
  r.roster.forEach((s, i) => (s.id = i));
  r.nextSoldierId = r.roster.length;
  initialiseRegiments(r);
  return new BattleEngine({
    ...battleSetup(r),
    terrain: "highland",
    highlandId,
    world: battlefields.expedition,
    enemyEliteCount: 0,
    enemies: [{ kind: "archer", count: enemy }],
    runUpgrades: upgrades,
  });
}
describe("Real highland assault", () => {
  it("lobs the actual piercing projectile over a clear cliff while preserving hit order", () => {
    const b = scenario([{ kind: "archer", count: 1 }], "twin-rear", 100, {
        "piercing-arrows": 1,
      }),
      source = b.store.units.find((u) => u.team === 0 && !u.hero)!,
      [ground, guard] = b.store.units.filter((u) => u.garrison);
    for (const u of b.store.units) u.cooldown = Infinity;
    Object.assign(source, { x: 730, y: 640, target: ground.id, cooldown: 0 });
    Object.assign(ground, { x: 730, y: 570, hp: 10000 });
    Object.assign(guard, { x: 730, y: 520, hp: 10000 });
    b.index.rebuild(b.store.units);
    b.combat.tick(0);
    b.combat.tick(1);
    const arrow = b.combat.impacts.find((i) => i.source === source.id)!;
    expect(arrow.projectilePath).toBeDefined();
    source.cooldown = Infinity;
    for (let t = 1.05; t < 2; t += 0.05) b.combat.tick(t);
    expect(ground.hp).toBeLessThan(10000);
    expect(guard.hp).toBeLessThan(10000);
    expect(arrow.projectilePath!.hitIds).toContain(ground.id);
    expect(arrow.projectilePath!.hitIds).toContain(guard.id);
    expect(arrow.projectilePath!.travelled).toBeGreaterThan(90);
    expect(b.combat.impacts).toHaveLength(0);
  });
  it("allows frontal lob acquisition, launch and actual uphill damage, and still permits rear shots", () => {
    const b = scenario([{ kind: "archer", count: 1 }]),
      source = b.store.units.find((u) => u.team === 0 && !u.hero)!,
      target = b.store.units.find((u) => u.garrison)!;
    for (const u of b.store.units) u.cooldown = Infinity;
    Object.assign(source, { x: 750, y: 600, target: target.id, cooldown: 0 });
    Object.assign(target, { x: 750, y: 440, hp: 10000 });
    b.index.rebuild(b.store.units);
    const hp = target.hp;
    highlandIntent(source, undefined, b.terrain, b.index, b.store, b.hero);
    expect(source.target).toBeGreaterThanOrEqual(0);
    expect(
      b.terrain.canAttack(source, b.store.require(source.target), true),
    ).toBe(true);
    source.target = target.id;
    b.combat.tick(0);
    expect(source.attackAt).toBeGreaterThanOrEqual(0);
    Object.assign(source, {
      attackAt: 0.1,
      attackTarget: target.id,
      cooldown: Infinity,
    });
    b.combat.tick(1);
    b.combat.tick(2);
    expect(b.combat.impacts).toHaveLength(0);
    expect(target.hp).toBeLessThan(hp);
    Object.assign(source, { x: 750, y: 250, cooldown: 0 });
    Object.assign(target, { x: 750, y: 340 });
    b.index.rebuild(b.store.units);
    expect(b.terrain.canAttack(source, target, true)).toBe(true);
    b.combat.tick(3);
    b.combat.tick(4);
    expect(b.combat.impacts.some((i) => i.source === source.id)).toBe(true);
    b.combat.tick(5);
    expect(target.hp).toBeLessThan(hp);
  });
  it("cancels an in-flight arrow when its target moves behind the solid mountain", () => {
    const b = scenario([{ kind: "archer", count: 1 }]),
      source = b.store.units.find((u) => u.team === 0 && !u.hero)!,
      target = b.store.units.find((u) => u.garrison)!;
    for (const u of b.store.units) u.cooldown = Infinity;
    Object.assign(source, { x: 730, y: 620, target: target.id, cooldown: 0 });
    Object.assign(target, { x: 730, y: 700, hp: 10000 });
    b.index.rebuild(b.store.units);
    b.combat.tick(0);
    b.combat.tick(1);
    expect(b.combat.impacts.some((i) => i.source === source.id)).toBe(true);
    Object.assign(target, { x: 730, y: 540 });
    source.cooldown = Infinity;
    const hp = target.hp;
    b.combat.tick(1.01);
    expect(b.combat.impacts).toHaveLength(0);
    b.combat.tick(3);
    expect(target.hp).toBe(hp);
  });
  it("retains a rear-ramp route for a lowland straggler when its regiment has already ascended", () => {
    const b = scenario([{ kind: "infantry", count: 100 }], "single-rear"),
      group = b.setup.regiments![0];
    const members = b.store.units.filter(
      (u) =>
        u.rosterId !== undefined && group.memberSoldierIds.includes(u.rosterId),
    );
    members.forEach((u, i) => {
      u.x = 670 + (i % 7) * 12;
      u.y = 340 + Math.floor(i / 7) * 12;
    });
    planHighlandRoutes(locateSquads(b.squads, b.store), b.terrain);
    const tail = members.at(-1)!;
    tail.x = 850;
    tail.y = 650;
    const routes = planHighlandRoutes(
        locateSquads(b.squads, b.store),
        b.terrain,
      ),
      route = routes.get(tail.squad)!;
    expect(route.points.some((p) => p.y < b.terrain.highland!.platform.y)).toBe(
      true,
    );
    const next = b.terrain.navigation.waypoint(
      tail,
      route.points,
      tail.stats.radius,
    );
    expect(Math.hypot(next.x - tail.x, next.y - tail.y)).toBeGreaterThan(1);
    expect(b.terrain.canMove(tail, next, tail.stats.radius)).toBe(true);
  });
  it("does not permanently cache an unreachable route when a regiment's planning member changes", () => {
    const walls = [
      { x: 100, y: 100, width: 200, height: 20 },
      { x: 100, y: 280, width: 200, height: 20 },
      { x: 100, y: 100, width: 20, height: 200 },
      { x: 280, y: 100, width: 20, height: 200 },
    ];
    const nav = new TerrainNavigation(
      walls,
      (p, r) =>
        !walls.some(
          (w) =>
            p.x > w.x - r &&
            p.x < w.x + w.width + r &&
            p.y > w.y - r &&
            p.y < w.y + w.height + r,
        ),
    );
    expect(
      nav.route("same-regiment", { x: 200, y: 200 }, { x: 500, y: 500 }, 6),
    ).toHaveLength(0);
    expect(
      nav.route("same-regiment", { x: 500, y: 400 }, { x: 500, y: 500 }, 6),
    ).toHaveLength(2);
  });
  it("resolves an arrow from its launch position even after the shooter moves behind a cliff", () => {
    const b = scenario([{ kind: "infantry", count: 1 }]);
    const source = b.store.units.find((u) => u.garrison)!,
      target = b.store.units.find((u) => u.team === 0 && !u.hero)!;
    for (const u of b.store.units) u.cooldown = Infinity;
    Object.assign(source, { x: 730, y: 500, target: target.id, cooldown: 0 });
    Object.assign(target, { x: 730, y: 700, hp: 10000 });
    b.index.rebuild(b.store.units);
    b.combat.tick(0);
    b.combat.tick(1);
    expect(b.combat.impacts.some((i) => i.source === source.id)).toBe(true);
    Object.assign(source, { x: 850, y: 280, cooldown: Infinity, attackAt: -1 });
    expect(b.terrain.canAttack(source, target, true)).toBe(false);
    const hp = target.hp;
    b.combat.tick(3);
    expect(target.hp).toBeLessThan(hp);
  });
  it("highland bowmen hold their homes and add 160 world units exactly once", () => {
    const b = scenario([{ kind: "infantry", count: 1 }]);
    const victim = b.store.units.find((u) => u.team === 0 && !u.hero)!;
    victim.x = 690;
    victim.y = 720;
    victim.prevX = victim.x;
    victim.prevY = victim.y;
    victim.stats.speed = 0;
    const guards = b.store.units.filter((u) => u.garrison),
      hp = guards.map((u) => u.stats.range);
    let attacks = 0,
      damage = 0;
    b.combat.observeAttackStart = (source, _target, _distance, reach) => {
      if (!source.garrison) return;
      attacks++;
      expect(reach - source.stats.range - 160).toBeCloseTo(victim.stats.radius);
    };
    b.events.subscribe((e) => {
      if (e.type === "damage" && e.observation?.source.team === 1)
        damage += e.amount;
    });
    for (let t = 0; t < 500 && !b.result; t++) b.step();
    expect(attacks).toBeGreaterThan(0);
    expect(damage).toBeGreaterThan(0);
    expect(
      guards.every(
        (u) =>
          b.terrain.elevation(u) === 1 &&
          Math.hypot(u.x - u.garrison!.home.x, u.y - u.garrison!.home.y) < 1,
      ),
    ).toBe(true);
    expect(guards.map((u) => u.stats.range)).toEqual(hp);
  });
  it.each(Object.keys(highlands) as HighlandId[])(
    "%s has an impassable front and connected rear ramp",
    (id) => {
      const t = new BattleTerrain("highland", battlefields.expedition, id),
        h = t.highland!;
      expect(t.canMove({ x: 850, y: 650 }, { x: 850, y: 480 }, 5)).toBe(false);
      expect(t.canAttack({ x: 850, y: 560 }, { x: 850, y: 525 }, false)).toBe(
        false,
      );
      const points = t.navigation.route(
        "infantry",
        { x: 850, y: 950 },
        { x: 690, y: 460 },
        16,
      );
      expect(points.length).toBeGreaterThan(3);
      expect(points.some((p) => p.y < h.platform.y)).toBe(true);
      for (let i = 1; i < points.length; i++)
        expect(t.canMove(points[i - 1], points[i], 16)).toBe(true);
      const b = scenario([{ kind: "infantry", count: 100 }], id);
      const guards = b.store.units.filter((u) => u.garrison);
      expect(guards.filter((u) => !u.leader)).toHaveLength(100);
      expect(guards.filter((u) => u.leader)).toHaveLength(2);
      expect(new Set(guards.map((u) => u.garrison!.regimentId)).size).toBe(2);
      for (const [i, u] of guards.entries())
        for (const v of guards.slice(i + 1))
          expect(Math.hypot(u.x - v.x, u.y - v.y)).toBeGreaterThanOrEqual(
            u.stats.radius + v.stats.radius,
          );
      expect(b.store.units.every((u) => t.isFree(u, u.stats.radius))).toBe(
        true,
      );
      expect(t.canAttack({ x: 850, y: 700 }, { x: 850, y: 530 }, true)).toBe(
        false,
      );
      expect(t.canAttack({ x: 850, y: 520 }, { x: 850, y: 700 }, true)).toBe(
        true,
      );
      expect(t.sample(690, 460).rangeBonus).toBe(160);
      expect(t.sample(h.ramps[0].exit.x, h.platform.y - 5).charge).toBe(false);
    },
  );
  it.each(["infantry", "cavalry"] as UnitKind[])(
    "%s really goes behind, ascends and kills a defender",
    (kind) => {
      const b = scenario([{ kind, count: 100 }]),
        behind = new Set<number>(),
        ascended = new Set<number>();
      let damage = 0,
        kills = 0,
        throughWall = 0;
      b.events.subscribe((e) => {
        if (
          e.type === "damage" &&
          e.observation?.source.kind === kind &&
          !e.observation.source.hero &&
          b.store.require(e.observation.target.id).garrison
        ) {
          damage += e.amount;
          kills += Number(e.observation.killed);
          expect(b.terrain.elevation(e.observation.source)).toBe(1);
        }
      });
      for (let tick = 0; tick < 3601 && !b.result; tick++) {
        b.step();
        for (const u of b.store.units)
          if (u.team === 0 && !u.hero && u.hp > 0) {
            if (u.y < b.terrain.highland!.platform.y - 20) behind.add(u.id);
            if (b.terrain.elevation(u) === 1) ascended.add(u.id);
            if (
              !b.terrain.canMove(
                { x: u.prevX, y: u.prevY },
                u,
                u.stats.radius - 0.05,
              )
            )
              throughWall++;
          }
      }
      console.info(
        "assault",
        JSON.stringify({
          kind,
          behind: behind.size,
          ascended: ascended.size,
          damage,
          kills,
          throughWall,
          result: b.result?.reason,
          alive: b.store.alive,
          searches: b.terrain.navigation.searches,
        }),
      );
      if (b.result?.reason === "timeout")
        console.info(
          "remaining",
          JSON.stringify(
            b.store.units
              .filter((u) => u.hp > 0)
              .map((u) => ({
                id: u.id,
                team: u.team,
                kind: u.kind,
                x: Math.round(u.x),
                y: Math.round(u.y),
                target: u.target,
                stuck: u.stuck,
                raid: u.raid,
                recharge: u.recharge,
              }))
              .slice(0, 24),
          ),
        );
      expect(behind.size).toBeGreaterThan(0);
      expect(ascended.size).toBeGreaterThan(0);
      expect(damage).toBeGreaterThan(0);
      expect(kills).toBeGreaterThan(0);
      expect(throughWall).toBe(0);
      expect(b.result?.reason).not.toBe("timeout");
    },
    90000,
  );
  it("pikes support the assault before all infantry die and never strike through a cliff", () => {
    const b = scenario(
      [
        { kind: "infantry", count: 80 },
        { kind: "spearman", count: 64 },
      ],
      "narrow-rear",
    );
    let secondLineDamage = 0,
      secondLineAttacks = 0;
    const march: unknown[] = [];
    b.events.subscribe((e) => {
      if (e.type !== "damage" || e.observation?.source.kind !== "spearman")
        return;
      const { source, target } = e.observation;
      expect(b.terrain.canAttack(source, target, false)).toBe(true);
      if (
        b.store.units.some(
          (u) =>
            u.team === 0 &&
            u.kind === "infantry" &&
            u.hp > 0 &&
            Math.hypot(u.x - source.x, u.y - source.y) < 50 &&
            Math.hypot(u.x - target.x, u.y - target.y) <
              Math.hypot(source.x - target.x, source.y - target.y),
        )
      ) {
        secondLineDamage += e.amount;
        secondLineAttacks++;
      }
    });
    for (let t = 0; t < 3601 && !b.result; t++) {
      b.step();
      if (t % 600 === 0)
        march.push({
          time: b.time,
          alive: [...b.store.alive],
          squads: locateSquads(b.squads, b.store)
            .filter((p) => p.squad.team === 0)
            .map((p) => ({
              kind: p.squad.kind,
              anchor: [p.squad.x, p.squad.y],
              actual: [p.x, p.y],
              top: p.top,
              count: p.living.length,
              elevated: p.living.filter((u) => b.terrain.elevation(u) === 1)
                .length,
            })),
          commands: [...b.regimentalFormation.commands]
            .filter(([id]) => !id.startsWith("enemy"))
            .map(([id, c]) => ({
              id,
              waiting: c.waiting,
              destination: c.destination,
            })),
        });
    }
    console.info(
      "pike-assault",
      JSON.stringify({
        secondLineDamage,
        secondLineAttacks,
        result: b.result?.reason,
      }),
    );
    if (b.result?.reason === "timeout")
      console.info(
        "pike-remaining",
        JSON.stringify(
          b.store.units
            .filter((u) => u.hp > 0)
            .slice(0, 12)
            .map((u) => ({
              id: u.id,
              team: u.team,
              x: Math.round(u.x),
              y: Math.round(u.y),
              target: u.target,
              stuck: u.stuck,
            })),
        ),
      );
    expect(secondLineDamage, JSON.stringify(march.slice(-2))).toBeGreaterThan(0);
    expect(secondLineAttacks).toBeGreaterThan(0);
    expect(b.result?.reason).not.toBe("timeout");
  }, 90000);
});
