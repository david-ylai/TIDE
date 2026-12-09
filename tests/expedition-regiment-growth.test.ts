import { describe, it, expect } from "vitest";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
  beginBattle,
  settleBattle,
} from "../src/expedition/campaign/progress";
import {
  buyRegiment,
  expandRegiment,
  reinforceRegiment,
} from "../src/expedition/campaign/regiments";
import { BattleEngine } from "../src/expedition/battle/engine";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";

describe("Kill-based regiment growth", () => {
  it("rejects malformed saved summaries instead of rendering broken result UI", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "bad-summary");
    const b = new BattleEngine(battleSetup(p.run));
    beginBattle(p.run);
    expect(
      settleBattle(p, {
        victory: true,
        reason: "victory",
        kills: 0,
        casualties: 0,
        deadRosterIds: [],
        seconds: 1,
        regimentProgress: b.growth.snapshot(),
      }),
    ).toBe(true);
    expect(migrateExpeditionSave(p).run).toEqual(p.run);
    for (const bad of [
      null,
      { length: 1 },
      [null],
      [...b.growth.snapshot(), b.growth.snapshot()[0]],
    ]) {
      const corrupt = structuredClone(p);
      Object.assign(corrupt.run!.result!, { regimentProgress: bad });
      expect(() => migrateExpeditionSave(corrupt)).toThrow(/regiment summary/);
    }
  });
  it("rejects duplicate or impossible settlement growth without changing gold or regiments", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "invalid-growth");
    const r = p.run;
    beginBattle(r);
    const before = structuredClone(r);
    const b = new BattleEngine(battleSetup(r)),
      rows = b.growth.snapshot();
    rows[1] = { ...rows[0] };
    expect(
      settleBattle(p, {
        victory: true,
        reason: "victory",
        kills: 1,
        casualties: 0,
        deadRosterIds: [],
        seconds: 1,
        regimentProgress: rows,
      }),
    ).toBe(false);
    expect(r).toEqual(before);
    const impossible = b.growth.snapshot();
    impossible[0].kills = 15;
    impossible[0].killCount = 15;
    impossible[0].level = 2;
    expect(
      settleBattle(p, {
        victory: true,
        reason: "victory",
        kills: 1,
        casualties: 0,
        deadRosterIds: [],
        seconds: 1,
        regimentProgress: impossible,
      }),
    ).toBe(false);
    expect(r).toEqual(before);
  });
  it("immediately levels only the last hitter's regiment, preserves HP ratio, capacity and gold", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "kills");
    const r = p.run;
    const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "plains",
        highlandId: undefined,
        enemies: [{ kind: "infantry", count: 60 }],
      }),
      g = r.regiments![0];
    const source = b.store.units.find(
        (u) => u.rosterId === g.memberSoldierIds[0],
      )!,
      other = b.store.units.find(
        (u) => u.rosterId === r.regiments![1].memberSoldierIds[0],
      )!;
    const hp = source.stats.hp,
      damage = source.stats.damage,
      count = b.store.units.length,
      otherHp = other.stats.hp;
    source.hp = hp / 2;
    let kills = 0;
    for (const u of b.store.units.filter((u) => u.team === 1)) {
      b.store.hurt(u, 100000, 0, { sourceId: source.id });
      b.store.hurt(u, 100000, 0, { sourceId: source.id });
      kills++;
      if (kills === 15) {
        expect(source.stats.hp).toBeCloseTo(hp * 1.05);
        expect(source.hp / source.stats.hp).toBeCloseTo(0.5);
        expect(source.visualTier).toBe(2);
      }
    }
    expect(b.growth.regiments[0].level).toBe(3);
    expect(b.growth.regiments[0].killCount).toBe(62);
    expect(source.stats.damage).toBeCloseTo(damage * 1.06);
    expect(other.stats.hp).toBe(otherHp);
    expect(b.store.units).toHaveLength(count);
    expect(r.gold).toBe(120);
    expect(r.regiments![0].level).toBe(1);
    beginBattle(r);
    settleBattle(p, {
      victory: true,
      reason: "victory",
      kills: 62,
      casualties: 0,
      deadRosterIds: [],
      seconds: 1,
      regimentProgress: b.growth.snapshot(),
    });
    expect(r.regiments![0].level).toBe(3);
    expect(migrateExpeditionSave(p).run!.regiments![0].killCount).toBe(62);
  });
  it.each(["infantry", "archer", "cavalry"] as const)(
    "credits a real %s combat kill exactly once",
    (kind) => {
      const r = newRegimentRun(
        newProgress().profile,
        "warrior",
        `credit-${kind}`,
      );
      r.gold = 1000;
      if (kind === "cavalry") buyRegiment(r, kind);
      const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "plains",
        highlandId: undefined,
        enemies: [{ kind: "infantry", count: 1 }],
      });
      const source = b.store.units.find(
        (u) => u.team === 0 && !u.hero && u.kind === kind,
      )!;
      for (const u of b.store.units)
        if (u.team === 0 && !u.hero && u !== source) b.store.hurt(u, 100000, 0);
      const target = b.store.units.find((u) => u.team === 1)!;
      for (const extra of b.store.units.filter(
        (u) => u.team === 1 && u !== target,
      ))
        b.store.hurt(extra, 100000, 0);
      source.x = 850;
      source.y = 850;
      target.x = 850;
      target.y = kind === "archer" ? 750 : 830;
      target.hp = 1;
      source.prevX = source.x;
      source.prevY = source.y;
      target.prevX = target.x;
      target.prevY = target.y;
      b.hero.x = 1500;
      b.hero.y = 1400;
      b.hero.stats.speed = 0;
      for (let t = 0; t < 400 && !b.result; t++) b.step();
      expect(b.result?.reason).toBe("victory");
      expect(b.growth.snapshot().reduce((n, g) => n + g.kills, 0)).toBe(1);
      expect(b.growth.regiments.find((g) => g.kind === kind)!.killCount).toBe(
        1,
      );
    },
  );
  it("expands five paid capacity separately, and reinforcement never changes kills or level", () => {
    const r = newRegimentRun(newProgress().profile, "mage", "capacity");
    r.gold = 10000;
    const g = r.regiments![1],
      old = g.memberSoldierIds.length;
    expect(g.capacity).toBe(10);
    expect(expandRegiment(r, g.regimentId)).toBe(true);
    expect(g.capacity).toBe(15);
    expect(g.memberSoldierIds.length).toBe(old + 5);
    expect(g.level).toBe(1);
    expect(g.killCount).toBe(0);
    reinforceRegiment(r, g.regimentId, 50);
    expect(g.memberSoldierIds).toHaveLength(15);
    while (g.capacity < 50) expandRegiment(r, g.regimentId);
    expect(expandRegiment(r, g.regimentId)).toBe(false);
    expect(g.capacity).toBe(50);
    expect(g.level).toBe(1);
  });
  it("migrates paid levels without losing any IDs, gold, wounds or abilities", () => {
    const p = newProgress();
    p.run = newRegimentRun(p.profile, "warrior", "migration");
    const old = structuredClone(p) as unknown as {
      version: number;
      run: typeof p.run;
    };
    old.version = 4;
    old.run!.regiments![0].level = 3;
    const legacy = old.run!.regiments![0] as Partial<
      import("../src/expedition/regiment-model").Regiment
    >;
    delete legacy.killCount;
    delete legacy.capacity;
    const restored = migrateExpeditionSave(old);
    expect(restored.version).toBe(7);
    expect(restored.run!.gold).toBe(p.run.gold);
    expect(restored.run!.roster).toEqual(p.run.roster);
    expect(restored.run!.regiments![0]).toMatchObject({
      level: 3,
      killCount: 40,
      capacity: 25,
    });
  });
});
