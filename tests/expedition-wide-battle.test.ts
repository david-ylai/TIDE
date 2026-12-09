import { describe, it, expect } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { regimentBattle } from "./fixtures/regiment-battle";
import { unitKinds } from "../src/expedition/model";

describe("Expanded battlefield real behaviors", () => {
  it("a deployed melee remnant closes a lateral gap smaller than the old wide-field deadband", () => {
    let damage = 0;
    const b = new BattleEngine(
      regimentBattle(
        [{ kind: "infantry", count: 16 }],
        [{ kind: "archer", count: 1 }],
        "forest",
      ),
      (hit) => {
        if (hit.source.team === 0 && !hit.source.hero) damage += hit.damage;
      },
    );
    const friends = b.store.units.filter((u) => u.team === 0 && !u.hero);
    const enemy = b.store.units.find((u) => u.team === 1)!;
    enemy.x = Math.max(...friends.map((u) => u.x)) + 160;
    enemy.y = Math.min(...friends.map((u) => u.y)) - 160;
    enemy.hp = enemy.stats.hp = 5000;
    enemy.stats.speed = 0;
    enemy.cooldown = Infinity;
    b.hero.stats.speed = 0;
    b.hero.cooldown = Infinity;
    const startX = Math.max(...friends.map((u) => u.x));
    for (let tick = 0; tick < 400 && !b.result; tick++) b.step();
    expect(Math.max(...friends.map((u) => u.x))).toBeGreaterThan(startX + 80);
    expect(damage).toBeGreaterThan(0);
  });
  it("80 infantry form a front and surviving rear soldiers move forward to replace losses", () => {
    const origins = new Map<number, { y: number; hp: number }>(),
      rearHits = new Set<number>();
    let first = Infinity,
      lossesAtReplacement = 0;
    const b = new BattleEngine(
      {
        ...regimentBattle(
          [{ kind: "infantry", count: 80 }],
          [{ kind: "infantry", count: 80 }],
        ),
        // Keep this controlled attrition fixture strong enough to exercise replacement,
        // independently of the live horde's deliberately weak individual soldiers.
        enemyHealthScale: 0.8,
        enemyDamageScale: 0.6,
        enemyArmorScale: 0.65,
      },
      (e) => {
        if (e.source.team !== 0 || e.source.hero) return;
        first = Math.min(first, e.at);
        const origin = origins.get(e.source.id);
        if (origin && origin.y > front + 20 && e.source.y < origin.y - 20) {
          rearHits.add(e.source.id);
          lossesAtReplacement = Math.max(
            lossesAtReplacement,
            b.store.units.filter((u) => u.team === 0 && !u.hero && u.hp <= 0)
              .length,
          );
        }
      },
    );
    const soldiers = b.store.units.filter((u) => u.team === 0 && !u.hero),
      front = Math.min(...soldiers.map((u) => u.y));
    for (const u of soldiers) origins.set(u.id, { y: u.y, hp: u.hp });
    for (let t = 0; t < 1800 && !b.result; t++) b.step();
    console.info(
      "wide-infantry",
      JSON.stringify({
        first,
        rearAttackers: rearHits.size,
        lossesAtReplacement,
        alive: b.store.alive,
        result: b.result?.reason,
      }),
    );
    expect(first).toBeLessThan(40);
    expect(rearHits.size).toBeGreaterThan(0);
    expect(lossesAtReplacement).toBeGreaterThan(0);
    expect(b.result?.reason).not.toBe("timeout");
  }, 60000);
  it("200 mixed soldiers traverse the bridge opening rather than its solid banks", () => {
    const mixed = unitKinds.map((kind) => ({ kind, count: 50 })),
      b = new BattleEngine(regimentBattle(mixed, mixed, "bridge"));
    let crossing = 0,
      invalid = 0;
    const initial = b.store.units.length;
    for (let t = 0; t < 1200 && !b.result; t++) {
      b.step();
      for (const u of b.store.units)
        if (u.hp > 0) {
          if (!b.terrain.isFree(u, u.stats.radius - 0.05)) invalid++;
          if (
            u.team === 0 &&
            !u.hero &&
            u.prevY > b.terrain.world.height * 0.5 &&
            u.y <= b.terrain.world.height * 0.5
          )
            crossing++;
        }
    }
    console.info(
      "wide-bridge-mixed",
      JSON.stringify({
        crossing,
        invalid,
        damage: b.statistics.damage,
        alive: b.store.alive,
        seconds: b.time,
      }),
    );
    expect(b.store.units).toHaveLength(initial);
    expect(invalid).toBe(0);
    expect(crossing).toBeGreaterThan(0);
    expect(b.statistics.damage).toBeGreaterThan(0);
  }, 60000);
  it("pikes actually attack from behind living infantry", () => {
    const supporting = new Set<number>();
    let example: unknown;
    let damage = 0,
      attacks = 0,
      kills = 0,
      first = Infinity;
    const b = new BattleEngine(
      regimentBattle(
        [
          { kind: "infantry", count: 80 },
          { kind: "spearman", count: 64 },
        ],
        [{ kind: "infantry", count: 160 }],
      ),
      (hit) => {
        if (hit.source.kind !== "spearman") return;
        const front = b.store.units.some(
          (u) =>
            u.hp > 0 &&
            u.team === 0 &&
            u.kind === "infantry" &&
            Math.hypot(u.x - hit.source.x, u.y - hit.source.y) < 55 &&
            Math.hypot(u.x - hit.target.x, u.y - hit.target.y) <
              Math.hypot(
                hit.source.x - hit.target.x,
                hit.source.y - hit.target.y,
              ),
        );
        if (front) {
          supporting.add(hit.source.id);
          example ??= {
            source: hit.source,
            target: hit.target,
            distance: Math.hypot(
              hit.source.x - hit.target.x,
              hit.source.y - hit.target.y,
            ),
          };
          damage += hit.damage;
          attacks++;
          kills += Number(hit.killed);
          first = Math.min(first, hit.at);
        }
      },
    );
    for (let t = 0; t < 2000 && !b.result; t++) b.step();
    console.info(
      "wide-pikes",
      JSON.stringify({
        damage,
        attacks,
        kills,
        first,
        spearmenInSupportPosition: supporting.size,
        spearmenInAttackRange: supporting.size,
        blockedSpearmen: b.store.units.filter(
          (u) =>
            u.team === 0 &&
            u.kind === "spearman" &&
            u.hp > 0 &&
            (u.stuck?.attempts ?? 0) >= 3,
        ).length,
        supportRepositionTime: first,
        example,
        alive: b.store.alive,
      }),
    );
    expect(damage).toBeGreaterThan(0);
    expect(attacks).toBeGreaterThan(0);
    expect(first).toBeLessThan(40);
  }, 60000);
  it("48 cavalry bypass the real 80-person screen and damage archers", () => {
    const reached = new Set<number>(),
      hit = new Set<number>(),
      attempted = new Set<number>(),
      completed = new Set<number>();
    let impacts = 0;
    let first = Infinity,
      damage = 0,
      example: unknown;
    const b = new BattleEngine(
      regimentBattle(
        [
          { kind: "infantry", count: 80 },
          { kind: "cavalry", count: 48 },
        ],
        [
          { kind: "infantry", count: 80 },
          { kind: "archer", count: 80 },
        ],
      ),
      (e) => {
        if (e.source.kind === "cavalry" && e.target.kind === "archer") {
          hit.add(e.source.id);
          impacts += Number(e.charge);
          first = Math.min(first, e.at);
          damage += e.damage;
          example ??= { source: e.source, target: e.target };
        }
      },
    );
    for (let t = 0; t < 2000 && !b.result; t++) {
      b.step();
      const archers = b.store.units.filter(
        (u) => u.team === 1 && u.kind === "archer" && u.hp > 0,
      );
      for (const u of b.store.units) {
        if (
          u.team === 0 &&
          u.kind === "cavalry" &&
          (u.raid?.phase === "outward" || u.raid?.phase === "bypass")
        )
          attempted.add(u.id);
        if (
          u.team === 0 &&
          u.kind === "cavalry" &&
          u.hp > 0 &&
          archers.some((a) => Math.hypot(u.x - a.x, u.y - a.y) < 35)
        ) {
          reached.add(u.id);
          if (u.raid?.phase !== "outward" && u.raid?.phase !== "bypass")
            completed.add(u.id);
        }
      }
    }
    console.info(
      "wide-cavalry",
      JSON.stringify({
        reached: reached.size,
        hitting: hit.size,
        impacts,
        flankAttempts: attempted.size,
        flankRoutesCompleted: completed.size,
        firstBacklineHit: first,
        backlineDamage: damage,
        stuckRiders: b.store.units.filter(
          (u) =>
            u.team === 0 &&
            u.kind === "cavalry" &&
            u.hp > 0 &&
            (u.stuck?.attempts ?? 0) >= 3,
        ).length,
        example,
        report: b.statistics.cavalry[0],
        alive: b.store.alive,
      }),
    );
    expect(reached.size).toBeGreaterThan(0);
    expect(hit.size).toBeGreaterThanOrEqual(8);
    expect(impacts).toBeGreaterThan(0);
  }, 60000);
  it.each([80, 200, 400, 800])(
    "%i vs same-size mixed armies keep bodies and engage",
    (count) => {
      const mixed = unitKinds.map((kind) => ({ kind, count: count / 4 }));
      const b = new BattleEngine(regimentBattle(mixed, mixed));
      const leaders = [
        b.setup.regiments!.length,
        b.setup.enemies.reduce((n, g) => n + Math.ceil(g.count / 50), 0),
      ];
      for (const team of [0, 1] as const) {
        expect(
          b.store.units.filter((u) => u.team === team && !u.hero && !u.leader),
        ).toHaveLength(count);
        expect(
          b.store.units.filter((u) => u.team === team && u.leader),
        ).toHaveLength(leaders[team]);
        expect(b.store.alive[team]).toBe(count + leaders[team]);
      }
      const ids = new Set(b.store.units.map((u) => u.id));
      for (let t = 0; t < 500 && !b.result; t++) b.step();
      expect(b.store.units).toHaveLength(
        count * 2 + leaders[0] + leaders[1] + 1,
      );
      expect(ids.size).toBe(count * 2 + leaders[0] + leaders[1] + 1);
      expect(b.statistics.damage).toBeGreaterThan(0);
      expect(
        b.store.units.every(
          (u) => Number.isFinite(u.x) && Number.isFinite(u.y),
        ),
      ).toBe(true);
    },
    60000,
  );
  it("a bridge still blocks flanks and frontal pikes still stop charging cavalry", () => {
    const b = new BattleEngine(
      regimentBattle(
        [{ kind: "cavalry", count: 80 }],
        [{ kind: "spearman", count: 100 }],
        "bridge",
      ),
    );
    for (let t = 0; t < 2400 && !b.result; t++) b.step();
    console.info(
      "wide-bridge-counter",
      JSON.stringify({
        blocks: b.statistics.cavalry[0].bracedStops,
        alive: b.store.alive,
        result: b.result?.reason,
      }),
    );
    expect(
      b.store.units
        .filter((u) => u.hp > 0)
        .every((u) => b.terrain.isFree(u, u.stats.radius)),
    ).toBe(true);
    expect(b.statistics.cavalry[0].bracedStops).toBeGreaterThan(0);
  }, 60000);
});
