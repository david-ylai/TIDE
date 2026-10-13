import { describe, expect, it } from "vitest";
import { expeditionBalance as B, heroes } from "../src/expedition/data/balance";
import { heroSkills } from "../src/expedition/data/hero-skills";
import { BattleEngine } from "../src/expedition/battle/engine";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { CombatSystem } from "../src/expedition/battle/combat";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { steerAroundAllies } from "../src/expedition/battle/steering";
import type {
  BattleSetup,
  HeroKind,
  TerrainKind,
} from "../src/expedition/model";

function skillScene(kind: HeroKind) {
  const store = new SoldierStore(),
    index = new SpatialIndex();
  const hero = store.add(heroes[kind].kind, 0, 480, 700, {
    hero: true,
    stats: heroes[kind].stats,
  });
  const near = store.add("infantry", 1, 480, 650);
  const far = store.add("infantry", 1, 480, 470);
  store.add("infantry", 1, 490, 475);
  for (const u of store.units) u.cooldown = Infinity;
  index.rebuild(store.units);
  return {
    store,
    index,
    hero,
    near,
    far,
    combat: new CombatSystem(store, index, new BattleTerrain("plains"), kind),
  };
}

function flankSetup(terrain: TerrainKind = "plains"): BattleSetup {
  return {
    roster: Array.from({ length: 32 }, (_, id) => ({
      id,
      kind: id < 16 ? "infantry" : "cavalry",
      wounded: false,
    })),
    enemies: [
      { kind: "spearman", count: 32 },
      { kind: "archer", count: 16 },
    ],
    hero: "warrior",
    terrain,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
    seed: 1,
  };
}

describe("V3 hero skill locality", () => {
  it("centers the warrior skill on the live hero through windup and ignores distant clusters", () => {
    const { store, index, hero, near, far, combat } = skillScene("warrior");
    expect(combat.useSkill(hero, 0)).toBe(true);
    expect(combat.impacts[0]).toMatchObject({
      x: hero.x,
      y: hero.y,
      kind: "slash",
      radius: heroSkills.warrior.radius,
    });
    expect(combat.useSkill(hero, 0)).toBe(false);
    hero.x += 20;
    index.rebuild(store.units);
    combat.tick(0.1);
    expect(combat.impacts[0].x).toBe(hero.x);
    expect(near.hp).toBe(near.stats.hp);
    combat.tick(heroSkills.warrior.windup);
    expect(near.hp).toBeLessThan(near.stats.hp);
    expect(far.hp).toBe(far.stats.hp);
  });
  it("does not spend cooldown when no enemy is inside the hero circle", () => {
    const { store, index, hero, near, combat } = skillScene("warrior");
    near.y = hero.y - heroSkills.warrior.radius - 1;
    index.rebuild(store.units);
    expect(combat.useSkill(hero, 0)).toBe(false);
    expect(combat.skillReadyAt).toBe(0);
    expect(combat.impacts).toHaveLength(0);
  });
  it("cancels a pending melee skill if the hero dies", () => {
    const { store, hero, near, combat } = skillScene("warrior");
    combat.useSkill(hero, 0);
    store.hurt(hero, 1000, 0.1);
    combat.tick(heroSkills.warrior.windup);
    expect(near.hp).toBe(near.stats.hp);
    expect(combat.impacts).toHaveLength(0);
  });
  it.each(["ranger", "mage"] as const)(
    "preserves remote cluster targeting for %s",
    (kind) => {
      const { hero, far, combat } = skillScene(kind);
      expect(combat.useSkill(hero, 0)).toBe(true);
      expect(combat.impacts[0]).toMatchObject({
        x: far.x,
        y: far.y,
        kind: kind === "ranger" ? "volley" : "spell",
      });
      const impactAt = Math.max(...combat.impacts.map(i => i.at));
      combat.tick(heroSkills[kind].windup - 0.01);
      expect(far.hp).toBe(far.stats.hp);
      combat.tick(impactAt);
      expect(far.hp).toBeLessThan(far.stats.hp);
    },
  );
});

describe("V3 flank routes and crowd steering", () => {
  it("abandons a raid when its ranged target squad is eliminated", () => {
    const battle = new BattleEngine(flankSetup());
    battle.step();
    const cavalry = battle.squads.find(
      (s) => s.team === 0 && s.kind === "cavalry",
    )!;
    expect(["outward", "bypass"]).toContain(cavalry.order?.phase);
    for (const u of battle.store.units)
      if (u.team === 1 && u.kind === "archer")
        battle.store.hurt(u, 10000, battle.time);
    battle.step();
    expect(cavalry.order?.role).toBe("flanker");
    expect(battle.squads[cavalry.order!.targetSquad].kind).toBe("spearman");
  });
  it("also gives enemy cavalry a backline route", () => {
    const battle = new BattleEngine({
      ...flankSetup(),
      roster: Array.from({ length: 32 }, (_, id) => ({
        id,
        kind: id < 16 ? "infantry" : "archer",
        wounded: false,
      })),
      enemies: [{ kind: "cavalry", count: 16 }],
    });
    battle.step();
    const enemy = battle.squads.find((s) => s.team === 1)!;
    expect(["outward", "bypass"]).toContain(enemy.order?.phase);
    expect(battle.squads[enemy.order!.targetSquad].kind).toBe("archer");
  });
  it("rides around a defended front and reaches ranged enemies without teleporting", () => {
    const battle = new BattleEngine(flankSetup());
    const riders = battle.store.units.filter(
      (u) => u.team === 0 && u.kind === "cavalry",
    );
    const guards = battle.store.units.filter(
      (u) => u.team === 1 && u.kind === "spearman",
    );
    for (const u of battle.store.units.filter((u) => u.team === 1)) {
      u.stats.speed = 0;
      u.stats.damage = 0;
      u.hp = u.stats.hp = 10000;
    }
    const left = Math.min(...guards.map((u) => u.x));
    const right = Math.max(...guards.map((u) => u.x));
    const front = Math.min(...guards.map((u) => u.y));
    let wentAround = false,
      reachedBackline = false;
    for (let tick = 0; tick < 1000 && !reachedBackline; tick++) {
      const before = riders.map((u) => ({ x: u.x, y: u.y }));
      battle.step();
      riders.forEach((u, i) =>
        expect(Math.hypot(u.x - before[i].x, u.y - before[i].y)).toBeLessThan(
          15,
        ),
      );
      wentAround ||= riders.some((u) => u.x < left - 30 || u.x > right + 30);
      reachedBackline = riders.some(
        (u) =>
          u.y < front &&
          u.attackAt >= 0 &&
          battle.store.units[u.attackTarget]?.kind === "archer",
      );
    }
    expect(wentAround).toBe(true);
    expect(
      reachedBackline,
      JSON.stringify({
        orders: battle.squads
          .filter((s) => s.kind === "cavalry")
          .map((s) => ({ x: s.x, y: s.y, order: s.order })),
        riders: riders.map((u) => ({
          x: u.x,
          y: u.y,
          target: u.target,
          hp: u.hp,
        })),
      }),
    ).toBe(true);
    expect(battle.store.units).toHaveLength(81);
  });
  it("keeps flanking disabled at a solid bridge chokepoint", () => {
    const battle = new BattleEngine(flankSetup("bridge"));
    for (let tick = 0; tick < 120; tick++) battle.step();
    expect(
      battle.squads
        .filter((s) => s.kind === "cavalry")
        .every((s) => s.order?.phase === "advance"),
    ).toBe(true);
    for (const u of battle.store.units.filter((u) => u.hp > 0))
      for (const o of battle.terrain.definition.obstacles) {
        expect(
          u.x > o.x - u.stats.radius &&
            u.x < o.x + o.width + u.stats.radius &&
            u.y > o.y - u.stats.radius &&
            u.y < o.y + o.height + u.stats.radius,
        ).toBe(false);
      }
  });
  it("selects a free side of an allied blocker without disabling collision", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains");
    const rear = store.add("infantry", 0, 480, 550);
    store.add("infantry", 0, 480, 537);
    index.rebuild(store.units);
    const goal = { x: 480, y: 450 };
    const point = steerAroundAllies(rear, goal, index, terrain);
    expect(Math.abs(point.x - rear.x)).toBeGreaterThan(5);
    expect(point.y).toBeLessThanOrEqual(rear.y);
    expect(rear.x).toBe(480);
    expect(rear.y).toBe(550);
  });
  it("separates the approach lanes of neighboring infantry squads", () => {
    const battle = new BattleEngine({
      ...flankSetup(),
      roster: Array.from({ length: 64 }, (_, id) => ({
        id,
        kind: "infantry",
        wounded: false,
      })),
      enemies: [{ kind: "infantry", count: 64 }],
    });
    for (let tick = 0; tick < 10; tick++) battle.step();
    const allies = battle.squads.filter((s) => s.team === 0);
    expect(
      new Set(allies.map((s) => s.order?.targetSquad)).size,
    ).toBeGreaterThan(1);
    expect(
      Math.max(...allies.map((s) => s.x)) - Math.min(...allies.map((s) => s.x)),
    ).toBeGreaterThan(180);
    expect(
      Math.max(...allies.map((s) => s.x)) - Math.min(...allies.map((s) => s.x)),
    ).toBeLessThan(B.width * 0.55);
  });
  it("moves a rear soldier around an occupied friendly front rank", () => {
    const battle = new BattleEngine({
      ...flankSetup(),
      roster: Array.from({ length: 8 }, (_, id) => ({
        id,
        kind: "infantry",
        wounded: false,
      })),
      enemies: [{ kind: "infantry", count: 1 }],
    });
    const allies = battle.store.units.filter((u) => u.team === 0 && !u.hero);
    const rear = allies[7];
    for (const [i, u] of allies.entries()) {
      u.x = 450 + i * 10;
      u.y = 520;
      u.attackAt = 10000;
    }
    rear.x = 480;
    rear.y = 540;
    rear.attackAt = -1;
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    enemy.x = 480;
    enemy.y = 475;
    enemy.attackAt = 10000;
    enemy.stats.speed = 0;
    battle.hero.x = 800;
    battle.hero.y = 800;
    battle.hero.attackAt = 10000;
    let reached = false;
    for (let tick = 0; tick < 200 && !reached; tick++) {
      battle.step();
      reached = rear.y < 510;
    }
    expect(reached, JSON.stringify({ x: rear.x, y: rear.y })).toBe(true);
    for (const ally of allies.slice(0, 7))
      expect(Math.hypot(ally.x - rear.x, ally.y - rear.y)).toBeGreaterThan(
        (rear.stats.radius + ally.stats.radius) * B.softCollision - 0.1,
      );
  });
});
