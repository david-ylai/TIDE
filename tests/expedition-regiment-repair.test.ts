import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
} from "../src/expedition/campaign/progress";
import {
  buyRegiment,
  sellRegiment,
  addRegimentMembers,
} from "../src/expedition/campaign/regiments";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
import { battlefields } from "../src/expedition/data/battlefields";
import { troops } from "../src/expedition/data/balance";
import type { BattleResult } from "../src/expedition/model";
import {
  planHighlandRoutes,
  highlandIntent,
} from "../src/expedition/battle/highland-tactics";
import { locateSquads } from "../src/expedition/battle/squad-tactics";

function fixture() {
  const p = newProgress();
  p.run = newRegimentRun(p.profile, "warrior", "repair");
  p.run.gold = 10000;
  return { p, r: p.run };
}

describe("Regiment repair: quick scenarios", () => {
  it("keeps regiment anchors progressing through a bridge rather than disabling both march systems", () => {
    const { r } = fixture();
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "bridge",
      highlandId: undefined,
      enemies: [{ kind: "infantry", count: 25 }],
    });
    const starts = b.store.units
      .filter((u) => u.team === 0 && !u.hero)
      .map((u) => u.y);
    for (let tick = 0; tick < 900 && !b.result; tick++) b.step();
    expect(
      b.store.units.some(
        (u) => u.team === 0 && !u.hero && u.y < Math.min(...starts) - 80,
      ),
    ).toBe(true);
    expect(b.store.dead[1]).toBeGreaterThan(0);
    expect(
      b.store.units.every((u) => b.terrain.isFree(u, u.stats.radius)),
    ).toBe(true);
  });
  it("preserves every enemy ordinary soldier and creates one independent leader per <=50 members", () => {
    const { r } = fixture();
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "plains",
      highlandId: undefined,
      enemies: [
        { kind: "infantry", count: 101 },
        { kind: "archer", count: 52 },
      ],
    });
    const enemies = b.store.units.filter((u) => u.team === 1);
    expect(enemies.filter((u) => !u.leader)).toHaveLength(153);
    expect(enemies.filter((u) => u.leader)).toHaveLength(5);
    expect(new Set(b.store.units.map((u) => u.id)).size).toBe(
      b.store.units.length,
    );
    for (const id of new Set(enemies.map((u) => u.regimentId))) {
      const group = enemies.filter((u) => u.regimentId === id);
      expect(group.filter((u) => u.leader)).toHaveLength(1);
      expect(group.length).toBeLessThanOrEqual(51);
      expect(group.every((u) => b.terrain.isFree(u, u.stats.radius))).toBe(
        true,
      );
      expect(b.regimentalFormation.commands.has(id!)).toBe(true);
      for (const u of group.filter((u) => !u.leader)) {
        expect(u.stats.hp).toBeCloseTo(
          troops[u.kind].hp * b.setup.enemyScale * b.setup.enemyHealthScale!,
        );
        expect(u.stats.speed).toBe(troops[u.kind].speed);
      }
    }
  });

  it.each([false, true])(
    "A/B: multiple regiments retain cohesion, contact and fill with leaders dead=%s",
    (killLeaders) => {
      const { r } = fixture();
      const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "plains",
        highlandId: undefined,
        enemies: [{ kind: "infantry", count: 110 }],
      });
      if (killLeaders)
        for (const u of b.store.units.filter((u) => u.leader))
          b.store.hurt(u, 1e6, 0);
      const initial = new Map(
        [...b.regimentalFormation.commands].map(([id, c]) => [
          id,
          { ...c.center },
        ]),
      );
      let hits = 0,
        maxSpread = 0;
      b.combat.journal.subscribe((event) => {
        if (event.type === "damage") hits++;
      });
      for (let tick = 0; tick < 800 && !b.result; tick++) {
        b.step();
        if (tick % 20 !== 0) continue;
        for (const [id, command] of b.regimentalFormation.commands) {
          const units = b.store.units.filter(
            (u) => u.regimentId === id && u.hp > 0,
          );
          if (!units.length) continue;
          const center = {
            x: units.reduce((n, u) => n + u.x, 0) / units.length,
            y: units.reduce((n, u) => n + u.y, 0) / units.length,
          };
          maxSpread = Math.max(
            maxSpread,
            ...units.map((u) => Math.hypot(u.x - center.x, u.y - center.y)),
          );
          expect(Number.isFinite(command.center.x)).toBe(true);
        }
      }
      const enemies = [...b.regimentalFormation.commands].filter(([id]) =>
        id.startsWith("enemy-"),
      );
      expect(
        new Set(enemies.map(([, c]) => Math.round(c.front.x))).size,
      ).toBeGreaterThan(1);
      expect(
        enemies.some(
          ([id, c]) =>
            Math.hypot(
              c.center.x - initial.get(id)!.x,
              c.center.y - initial.get(id)!.y,
            ) > 80,
        ),
      ).toBe(true);
      expect(hits).toBeGreaterThan(0);
      expect(maxSpread).toBeLessThan(190);
      if (killLeaders)
        expect(
          b.store.units.filter((u) => u.leader).every((u) => u.hp === 0),
        ).toBe(true);
      console.info(
        JSON.stringify({
          scenario: killLeaders ? "leaders-dead" : "regiment-contact",
          hits,
          maxSpread,
          enemyLanes: enemies.map(([, c]) => Math.round(c.front.x)),
          result: b.result?.reason ?? "ongoing",
        }),
      );
    },
  );
});

describe("Height-aware archery", () => {
  it.each(["infantry", "cavalry"] as const)(
    "small %s regiment still uses the rear ramp and deals actual platform damage",
    (kind) => {
      const { r } = fixture();
      buyRegiment(r, kind);
      const g = r.regiments!.at(-1)!;
      for (const other of [...r.regiments!])
        if (other !== g) sellRegiment(r, other.regimentId);
      const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "highland",
        highlandId: "twin-rear",
        enemies: [{ kind: "archer", count: 2 }],
      });
      b.hero.cooldown = Infinity;
      b.hero.stats.damage = 0;
      let platformDamage = 0,
        ascended = false,
        behind = false;
      b.events.subscribe((e) => {
        if (
          e.type === "damage" &&
          e.observation?.source.team === 0 &&
          !e.observation.source.hero &&
          b.store.require(e.observation.target.id).garrison
        )
          platformDamage += e.amount;
      });
      for (let t = 0; t < 1200 && !b.result; t++) {
        b.step();
        for (const u of b.store.units.filter(
          (u) => u.team === 0 && !u.hero && u.hp > 0,
        )) {
          behind ||= u.y < b.terrain.highland!.platform.y;
          ascended ||= b.terrain.elevation(u) === 1;
          expect(
            b.terrain.canMove(
              { x: u.prevX, y: u.prevY },
              u,
              u.stats.radius - 0.05,
            ),
          ).toBe(true);
        }
        if (platformDamage > 0) break;
      }
      expect(behind).toBe(true);
      expect(ascended).toBe(true);
      expect(platformDamage).toBeGreaterThan(0);
    },
  );
  it("repositions a blocked ground bow regiment to a clear ground firing position, not up the ramp", () => {
    const { r } = fixture();
    for (const g of [...r.regiments!])
      if (g.kind !== "archer") sellRegiment(r, g.regimentId);
    const g = r.regiments![0];
    g.memberSoldierIds = g.memberSoldierIds.slice(0, 1);
    r.roster = r.roster.filter((u) => g.memberSoldierIds.includes(u.id));
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "highland",
      highlandId: "twin-rear",
      enemies: [{ kind: "archer", count: 1 }],
    });
    b.store.units
      .filter((u) => u.team === 0 && !u.hero)
      .forEach((u, i) => {
        Object.assign(u, {
          x: 750 + i * 12,
          y: 556,
          prevX: 750 + i * 12,
          prevY: 556,
        });
      });
    b.store.units
      .filter((u) => u.garrison)
      .forEach((u, i) => {
        Object.assign(u, {
          x: 750 + i * 12,
          y: 524,
          prevX: 750 + i * 12,
          prevY: 524,
        });
      });
    const source = b.store.units[0],
      target = b.store.units.find((u) => u.garrison)!;
    expect(b.terrain.canAttack(source, target, true)).toBe(false);
    b.index.rebuild(b.store.units);
    const route = planHighlandRoutes(
      locateSquads(b.squads, b.store),
      b.terrain,
    ).get(source.squad)!;
    const firing = route.points.at(-1)!;
    expect(b.terrain.elevation(firing)).toBe(0);
    expect(b.terrain.canAttack(firing, target, true)).toBe(true);
    expect(Math.hypot(firing.x - target.x, firing.y - target.y)).toBeLessThan(
      source.stats.range,
    );
    const intent = highlandIntent(
      source,
      route,
      b.terrain,
      b.index,
      b.store,
      b.hero,
      b.regimentalFormation,
    );
    expect(intent.destination).toBeDefined();
    expect(
      b.terrain.canMove(source, intent.destination!, source.stats.radius),
    ).toBe(true);
  });
  it("C: deals actual uphill/downhill damage, respects solid terrain and keeps the front impassable", () => {
    const { r } = fixture();
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "highland",
      highlandId: "twin-rear",
      enemies: [{ kind: "archer", count: 60 }],
    });
    const source = b.store.units.find(
      (u) => u.team === 0 && u.kind === "archer" && !u.leader,
    )!;
    const target = b.store.units.find((u) => u.garrison && !u.leader)!;
    for (const u of b.store.units) u.cooldown = Infinity;
    Object.assign(source, { x: 750, y: 600, cooldown: 0, target: target.id });
    Object.assign(target, { x: 750, y: 440, hp: 10000 });
    b.index.rebuild(b.store.units);
    expect(b.terrain.canMove(source, target, source.stats.radius)).toBe(false);
    expect(b.terrain.canAttack(source, target, false)).toBe(false);
    expect(b.terrain.canAttack(source, target, true)).toBe(true);
    b.combat.tick(0);
    b.combat.tick(1);
    expect(b.combat.impacts.some((i) => i.source === source.id)).toBe(true);
    b.combat.tick(2);
    expect(target.hp).toBeLessThan(10000);
    Object.assign(source, { cooldown: Infinity, hp: 10000 });
    Object.assign(target, { target: source.id, cooldown: 0 });
    b.index.rebuild(b.store.units);
    b.combat.tick(3);
    b.combat.tick(4);
    b.combat.tick(5);
    expect(source.hp).toBeLessThan(10000);
    expect(b.terrain.attackRange(target)).toBe(target.stats.range + 160);
    expect(b.terrain.attackRange(target)).toBe(target.stats.range + 160);
    expect(b.terrain.attackRange({ ...target, y: 600 })).toBe(
      target.stats.range,
    );
    const hp = target.hp;
    Object.assign(source, { y: 556, cooldown: 0, target: target.id });
    Object.assign(target, { y: 524, cooldown: Infinity });
    b.index.rebuild(b.store.units);
    expect(b.terrain.canAttack(source, target, true)).toBe(false);
    b.combat.tick(6);
    b.combat.tick(7);
    b.combat.tick(8);
    expect(target.hp).toBe(hp);
    expect(b.combat.impacts.some((i) => i.source === source.id)).toBe(false);
    const guards = b.store.units.filter((u) => u.garrison);
    expect(guards.filter((u) => !u.leader)).toHaveLength(60);
    expect(guards.filter((u) => u.leader)).toHaveLength(2);
    expect(guards.every((u) => b.terrain.isFree(u, u.stats.radius))).toBe(true);
    expect(new Set(guards.map((u) => `${u.x},${u.y}`)).size).toBe(62);
  });

  it("blocks an arc through the mountain while the rear opening and actual ramp remain legal", () => {
    const t = new BattleTerrain(
      "highland",
      battlefields.expedition,
      "twin-rear",
    );
    expect(t.canAttack({ x: 850, y: 600 }, { x: 850, y: 280 }, true)).toBe(
      false,
    );
    expect(t.canAttack({ x: 750, y: 250 }, { x: 750, y: 340 }, true)).toBe(
      true,
    );
    expect(t.canMove({ x: 750, y: 250 }, { x: 750, y: 340 }, 5)).toBe(true);
  });
});

describe("85% ordinary casualty recovery", () => {
  it("rejects duplicate casualty IDs before changing military merit, gold or the roster", () => {
    const { p, r } = fixture();
    beginBattle(r);
    const before = structuredClone(p);
    const id = r.roster[0].id;
    expect(
      settleBattle(p, {
        victory: true,
        reason: "victory",
        kills: 0,
        casualties: 1,
        deadRosterIds: [id, id],
        seconds: 1,
      }),
    ).toBe(false);
    expect(p).toEqual(before);
  });
  it.each([0, 1, 2, 3, 7, 10, 20, 40, 50])(
    "D: rounds %i losses per regiment, retains IDs, wounds and saves exactly once",
    (deadCount) => {
      const { p, r } = fixture();
      buyRegiment(r, "infantry");
      const g = r.regiments!.at(-1)!;
      for (const other of [...r.regiments!])
        if (other !== g) sellRegiment(r, other.regimentId);
      while (g.memberSoldierIds.length < Math.max(10, deadCount))
        addRegimentMembers(r, g.regimentId);
      const original = [...g.memberSoldierIds],
        nextId = r.nextSoldierId,
        leaderId = g.leaderId;
      const dead = original.slice(0, deadCount),
        recovered = Math.round(deadCount * 0.85);
      const result: BattleResult = {
        victory: true,
        reason: "victory",
        kills: 0,
        casualties: deadCount,
        deadRosterIds: dead,
        seconds: 1,
        regimentProgress: [
          {
            regimentId: g.regimentId,
            level: 1,
            killCount: 0,
            kills: 0,
            casualties: deadCount,
            fromLevel: 1,
            deployedMembers: original.length,
            leaderDied: true,
          },
        ],
      };
      beginBattle(r);
      expect(settleBattle(p, result)).toBe(true);
      expect(r.roster).toHaveLength(original.length - deadCount + recovered);
      expect(g.memberSoldierIds).toHaveLength(r.roster.length);
      expect(r.result!.recoveredRosterIds).toEqual(dead.slice(0, recovered));
      expect(r.roster.filter((u) => u.wounded)).toHaveLength(recovered);
      expect(r.nextSoldierId).toBe(nextId);
      const settled = structuredClone(p);
      expect(settleBattle(p, result)).toBe(false);
      expect(p).toEqual(settled);
      expect(migrateExpeditionSave(p)).toEqual(p);
      expect(migrateExpeditionSave(migrateExpeditionSave(p))).toEqual(p);
      const setup = battleSetup(r);
      const b = new BattleEngine({
        ...setup,
        enemies: [{ kind: "infantry", count: 1 }],
      });
      const leader = b.store.units.find((u) => u.team === 0 && u.leader)!;
      expect(leader.rosterId).toBe(leaderId);
      expect(leader.hp).toBe(leader.stats.hp);
      const ordinary = b.store.units.filter(
        (u) => u.team === 0 && !u.hero && !u.leader,
      );
      expect(ordinary).toHaveLength(r.roster.length);
      for (const u of ordinary)
        expect(u.hp / u.stats.hp).toBe(dead.includes(u.rosterId) ? 0.5 : 1);
      const bad = structuredClone(p);
      bad.run!.result!.recoveredRosterIds = [g.leaderId];
      expect(() => migrateExpeditionSave(bad)).toThrow();
    },
  );

  it("recovers per regiment rather than total losses and does not continue a defeated run", () => {
    const { p, r } = fixture();
    const dead = r.regiments!.map((g) => g.memberSoldierIds[0]);
    const result: BattleResult = {
      victory: false,
      reason: "wipe",
      kills: 1,
      casualties: dead.length,
      deadRosterIds: dead,
      seconds: 5,
    };
    beginBattle(r);
    expect(settleBattle(p, result)).toBe(true);
    expect(r.result!.recoveredRosterIds).toEqual(dead.sort((a, b) => a - b));
    expect(r.banked).toBe(true);
    expect(r.phase).toBe("result");
    expect(r.pendingOffer).toBeNull();
    expect(migrateExpeditionSave(p).run).toEqual(r);
  });

  it("migrates an already-settled v6 result without retroactive recovery or duplication", () => {
    const { p, r } = fixture();
    const dead = r.regiments![0].memberSoldierIds[0];
    r.regiments![0].memberSoldierIds = r.regiments![0].memberSoldierIds.filter(
      (id) => id !== dead,
    );
    r.roster = r.roster.filter((s) => s.id !== dead);
    r.phase = "result";
    r.banked = true;
    r.result = {
      victory: false,
      reason: "wipe",
      kills: 0,
      casualties: 1,
      deadRosterIds: [dead],
      seconds: 5,
      gold: 0,
      points: 0,
    };
    const old = { ...p, version: 6 };
    const migrated = migrateExpeditionSave(old);
    expect(migrated.version).toBe(7);
    expect(migrated.run!.roster).toEqual(r.roster);
    expect(migrated.run!.result!.recoveredRosterIds).toEqual([]);
    expect(migrateExpeditionSave(migrated)).toEqual(migrated);
  });
});
