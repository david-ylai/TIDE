import { describe, expect, it } from "vitest";
import {
  newRegimentRun,
  newProgress,
  battleSetup,
} from "../src/expedition/campaign/progress";
import {
  buyRegiment,
  reinforceRegiment,
  moveRegiment,
  expandRegiment,
  sellRegiment,
} from "../src/expedition/campaign/regiments";
import { BattleEngine } from "../src/expedition/battle/engine";
import { unitKinds } from "../src/expedition/model";
import { troops } from "../src/expedition/data/balance";
import { locateSquads } from "../src/expedition/battle/squad-tactics";
import { advanceRegimentSquads } from "../src/expedition/battle/formation-march";
import { campaignMap } from "../src/expedition/campaign/routes";
import { routeRules } from "../src/expedition/data/routes";
import { initialiseRegiments } from "../src/expedition/campaign/regiments";
describe("Regiments deploy individuals", () => {
  it.each(["warrior", "ranger", "mage"] as const)(
    "keeps %s on-screen when only the last archer cell is occupied",
    (hero) => {
      const r = newRegimentRun(newProgress().profile, hero, "rear-hero");
      r.stage = 14;
      for (const g of [...r.regiments!])
        if (g.kind !== "archer") sellRegiment(r, g.regimentId);
      moveRegiment(r, r.regiments![0].regimentId, 49);
      const b = new BattleEngine({ ...battleSetup(r), terrain: "bridge" });
      expect(b.hero.y).toBeGreaterThan(900);
      expect(b.terrain.isFree(b.hero, b.hero.stats.radius)).toBe(true);
      expect(b.hero.prevY).toBe(b.hero.y);
    },
  );
  it("does not let defeated wings pin a surviving off-centre regiment", () => {
    const r = newRegimentRun(newProgress().profile, "warrior", "flank-remnant");
    r.stage = 14;
    moveRegiment(r, r.regiments![0].regimentId, 0);
    moveRegiment(r, r.regiments![1].regimentId, 9);
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "plains",
      highlandId: undefined,
      enemies: [{ kind: "infantry", count: 8 }],
    });
    for (const u of b.store.units)
      if (u.team === 0 && !u.hero && u.kind !== "infantry")
        b.store.hurt(u, 1000000, 0);
    const home = { ...b.squads[0].home! };
    const x = b.squads[0].x;
    const actualX = b.store.units.find((u) => u.team === 0 && !u.hero)!.x;
    b.index.rebuild(b.store.units);
    b.regimentalFormation.update(
      locateSquads(b.squads, b.store),
      b.terrain,
      0.05,
    );
    expect(b.squads[0].x).toBe(x);
    advanceRegimentSquads(
      locateSquads(b.squads, b.store),
      b.regimentalFormation.commands,
      b.terrain,
      0.05,
      new Map(),
      new Map(),
    );
    expect(b.squads[0].x).toBeGreaterThan(x);
    expect(b.squads[0].x - x).toBeLessThan(4);
    expect(b.squads[0].home).toEqual(home);
    expect(b.store.units.find((u) => u.team === 0 && !u.hero)!.x).toBe(actualX);
    expect(b.store.alive[0]).toBe(25);
  });
  it("uses the chosen grid position, preserves IDs, local stats and anchors on formation changes", () => {
    const r = newRegimentRun(newProgress().profile, "warrior", "deploy");
    r.gold = 10000;
    const g = r.regiments![0];
    moveRegiment(r, g.regimentId, 15);
    expandRegiment(r, g.regimentId);
    g.level = 2;
    g.killCount = 15;
    const b = new BattleEngine(battleSetup(r));
    expect(
      b.squads.filter((s) => s.team === 0).every((s) => s.members.length <= 16),
    ).toBe(true);
    expect(
      b.store.units
        .filter((s) => s.team === 0 && !s.hero)
        .map((s) => s.rosterId)
        .sort((a, b) => a - b),
    ).toEqual(
      [
        ...r.roster.map((s) => s.id),
        ...r.regiments!.map((g) => g.leaderId),
      ].sort((a, b) => a - b),
    );
    const member = b.store.units.find(
      (s) => s.rosterId === g.memberSoldierIds[0],
    )!;
    expect(member.x).toBeGreaterThan(480);
    expect(member.y).toBeGreaterThan(680);
    expect(member.stats.hp).toBeCloseTo(troops.infantry.hp * 1.05);
    const homes = b.squads
      .filter((s) => s.team === 0)
      .map((s) => ({ ...s.home! }));
    b.setFormation("shieldWall");
    expect(
      b.squads.filter((s) => s.team === 0).map((s) => s.pendingHome),
    ).toEqual(homes);
  });
  it.each([
    [200, 300],
    [800, 1200],
    [1000, 1500],
    [2500, 3750],
  ])(
    "deploys %i vs %i without losing an individual",
    (friendly, enemy) => {
      const r = newRegimentRun(newProgress().profile, "warrior", "scale");
      r.stage = 14;
      r.gold = 1000000;
      for (const g of r.regiments!) {
        while (g.capacity < 50) expandRegiment(r, g.regimentId);
        reinforceRegiment(r, g.regimentId, 50);
      }
      let i = 0;
      while (r.roster.length < friendly) {
        buyRegiment(r, unitKinds[i++ % 4]);
        const g = r.regiments!.at(-1)!;
        while (g.capacity < 50 && r.roster.length < friendly)
          expandRegiment(r, g.regimentId);
        reinforceRegiment(
          r,
          g.regimentId,
          Math.min(40, friendly - r.roster.length),
        );
      }
      const b = new BattleEngine({
        ...battleSetup(r),
        terrain: "plains",
        enemies: [
          { kind: "infantry", count: Math.round(enemy * 0.5) },
          { kind: "spearman", count: Math.round(enemy * 0.2) },
          { kind: "archer", count: Math.round(enemy * 0.2) },
          {
            kind: "cavalry",
            count:
              enemy - Math.round(enemy * 0.5) - Math.round(enemy * 0.2) * 2,
          },
        ],
      });
      const leaders = r.regiments!.length;
      const enemyLeaders = b.setup.enemies.reduce(
        (n, g) => n + Math.ceil(g.count / 50),
        0,
      );
      expect(b.store.alive).toEqual([friendly + leaders, enemy + enemyLeaders]);
      expect(b.store.units).toHaveLength(
        friendly + leaders + enemy + enemyLeaders + 1,
      );
      expect(
        new Set(
          b.store.units
            .filter((s) => !s.hero)
            .map((s) => `${s.x.toFixed(3)},${s.y.toFixed(3)}`),
        ).size,
      ).toBe(friendly + leaders + enemy + enemyLeaders);
      expect(
        b.store.units.every(
          (s) =>
            Number.isFinite(s.x) &&
            s.x > 0 &&
            s.x < b.terrain.world.width &&
            s.y > 0 &&
            s.y < b.terrain.world.height,
        ),
      ).toBe(true);
      for (let t = 0; t < 5; t++) b.step();
      expect(b.store.units).toHaveLength(
        friendly + leaders + enemy + enemyLeaders + 1,
      );
    },
    30000,
  );
  it("deploys all fifty full regiments below the bridge without coincident bodies", () => {
    const r = newRegimentRun(newProgress().profile, "warrior", "bridge-grid");
    r.stage = 14;
    r.gold = 1000000;
    for (const g of r.regiments!) {
      while (g.capacity < 50) expandRegiment(r, g.regimentId);
      reinforceRegiment(r, g.regimentId, 50);
    }
    while (r.regiments!.length < 50) {
      buyRegiment(r, "cavalry");
      while (r.regiments!.at(-1)!.capacity < 50)
        expandRegiment(r, r.regiments!.at(-1)!.regimentId);
      reinforceRegiment(r, r.regiments!.at(-1)!.regimentId, 50);
    }
    const b = new BattleEngine({
      ...battleSetup(r),
      terrain: "bridge",
      enemies: [{ kind: "infantry", count: 60 }],
    });
    const friends = b.store.units.filter((u) => u.team === 0 && !u.hero);
    expect(friends).toHaveLength(2550);
    expect(friends.every((u) => b.terrain.isFree(u, u.stats.radius))).toBe(
      true,
    );
    expect(new Set(friends.map((u) => `${u.x},${u.y}`)).size).toBe(2550);
    for (const u of friends)
      for (const other of b.index.nearby(u.x, u.y, u.stats.radius * 2, 0))
        if (other.id !== u.id && !other.hero)
          expect(
            Math.hypot(u.x - other.x, u.y - other.y),
          ).toBeGreaterThanOrEqual(
            (u.stats.radius + other.stats.radius) * 0.98,
          );
  });
  it("smokes every connected route variant with its actual terrain and enemy count", () => {
    const base = newRegimentRun(newProgress().profile, "mage", "all-routes");
    for (const node of campaignMap(base.route!.mapSeed).nodes) {
      const r = structuredClone(base);
      r.stage = node.stageIndex;
      r.route!.currentMapNodeId = node.nodeId;
      r.gold = 1000000;
      const target = routeRules.expectedArmy[r.stage];
      r.regiments = undefined;
      r.roster = Array.from({ length: target }, (_, id) => ({
        id,
        kind: unitKinds[Math.min(3, Math.floor(id / (target / 4)))],
        wounded: false,
      }));
      r.nextSoldierId = target;
      initialiseRegiments(r);
      const b = new BattleEngine(battleSetup(r));
      expect(b.store.alive).toEqual([
        r.roster.length + r.regiments!.length,
        Math.round(target * routeRules.enemyRatios[r.stage]) *
          routeRules.enemyHorde.count +
          b.setup.enemies.reduce((n, g) => n + Math.ceil(g.count / 50), 0),
      ]);
      expect(
        b.store.units.every((u) => b.terrain.isFree(u, u.stats.radius)),
      ).toBe(true);
      for (let t = 0; t < 5; t++) b.step();
      expect(
        b.store.units.every(
          (u) => Number.isFinite(u.x) && Number.isFinite(u.y),
        ),
      ).toBe(true);
    }
  }, 60000);
});
