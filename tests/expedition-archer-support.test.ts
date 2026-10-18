import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import type { BattleSetup, FormationId } from "../src/expedition/model";
import { moveArmy } from "../src/expedition/battle/movement";
import { rangedSupportPositions } from "../src/expedition/battle/ranged-support";
import { locateSquads } from "../src/expedition/battle/squad-tactics";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { trialSetup } from "../src/expedition/trials/setup";
import { regimentBattle } from "./fixtures/regiment-battle";

function supportedBattle(formation: FormationId = "standard") {
  const setup: BattleSetup = {
    roster: Array.from({ length: 96 }, (_, id) => ({
      id,
      kind: id < 64 ? "infantry" : id < 80 ? "spearman" : "archer",
      wounded: false,
    })),
    enemies: [{ kind: "infantry", count: 16 }],
    hero: "warrior",
    terrain: "plains",
    formation,
    seed: 1,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
  };
  const battle = new BattleEngine(setup);
  // Isolate a held contact: front-line health prevents early deaths from masking rear movement.
  const melee = battle.store.units.filter(
    (u) => u.team === 0 && !u.hero && u.kind !== "archer",
  );
  const leading = melee.filter(
    (u) => u.y <= Math.min(...melee.map((v) => v.y)) + B.slotSpacing,
  );
  battle.store.units
    .filter((u) => u.team === 1)
    .forEach((u, i) => {
      const guard = leading[i % leading.length];
      u.x = guard.x;
      u.y = guard.y - guard.stats.range;
      u.hp = u.stats.hp = 10000;
      u.stats.speed = 0;
      u.cooldown = Infinity;
    });
  for (const u of melee) u.hp = u.stats.hp = 10000;
  battle.hero.cooldown = Infinity;
  return battle;
}

describe("Ranged support behind an engaged formation", () => {
  it("closes into forest shooting range against archer remnants even when the friendly front cannot advance", () => {
    let damage = 0;
    const battle = new BattleEngine(
      regimentBattle(
        [
          { kind: "infantry", count: 16 },
          { kind: "archer", count: 16 },
        ],
        [{ kind: "archer", count: 1 }],
        "forest",
      ),
      (hit) => {
        if (
          hit.source.team === 0 &&
          !hit.source.hero &&
          hit.source.kind === "archer"
        )
          damage += hit.damage;
      },
    );
    const guards = battle.store.units.filter(
      (u) => u.team === 0 && !u.hero && u.kind === "infantry",
    );
    const archers = battle.store.units.filter(
      (u) => u.team === 0 && !u.hero && u.kind === "archer",
    );
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    enemy.x = guards[0].x + 110;
    enemy.y = guards[0].y - 160;
    enemy.stats.speed = 0;
    enemy.cooldown = Infinity;
    enemy.hp = enemy.stats.hp = 5000;
    for (const u of guards) {
      u.stats.speed = 0;
      u.cooldown = Infinity;
    }
    battle.hero.stats.speed = 0;
    battle.hero.cooldown = Infinity;
    const y = Math.min(...archers.map((u) => u.y));
    for (let tick = 0; tick < 500 && !battle.result; tick++) battle.step();
    expect(Math.min(...archers.map((u) => u.y))).toBeLessThan(y - 100);
    expect(damage).toBeGreaterThan(0);
  });
  it.each(["standard", "shieldWall"] as const)(
    "%s: out-of-range archers walk into shooting distance while melee holds",
    (formation) => {
      const battle = supportedBattle(formation);
      const archers = battle.store.units.filter(
        (u) => u.team === 0 && !u.hero && u.kind === "archer",
      );
      const start = archers.map((u) => u.y);
      const shooters = new Set<number>();
      battle.events.subscribe((event) => {
        if (
          event.type === "damage" &&
          event.observation?.source.team === 0 &&
          event.observation.source.kind === "archer"
        )
          shooters.add(event.sourceId!);
      });
      for (let tick = 0; tick < B.hz * 6; tick++) battle.step();
      expect(
        archers.filter((u, i) => u.y < start[i] - B.slotSpacing).length,
      ).toBeGreaterThan(8);
      expect(shooters.size).toBeGreaterThanOrEqual(12);
      expect(battle.formation.anchors[0].y).toBeGreaterThan(
        B.formationFrontY - B.anchorLead,
      );
      expect(battle.store.alive[0]).toBe(96);
    },
  );
  it("holds shooting positions once the entire protected squad can reach living enemies", () => {
    const battle = supportedBattle();
    const archers = battle.store.units.filter(
      (u) => u.team === 0 && !u.hero && u.kind === "archer",
    );
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    for (const u of archers) {
      u.x = enemy.x + u.slotX;
      u.y = enemy.y + 100 + u.slotY;
      u.target = enemy.id;
    }
    const before = archers.map((u) => ({ x: u.x, y: u.y }));
    for (let tick = 0; tick < B.hz; tick++) {
      battle.index.rebuild(battle.store.units);
      moveArmy(
        battle.store,
        battle.squads,
        battle.hero,
        battle.index,
        battle.terrain,
        tick / B.hz,
        1 / B.hz,
        battle.formation,
      );
    }
    expect(archers.map((u) => ({ x: u.x, y: u.y }))).toEqual(before);
  });
  it("replaces an out-of-range retained target with a living enemy already inside shooting range", () => {
    const battle = supportedBattle();
    const archer = battle.store.units.find(
      (u) => u.team === 0 && !u.hero && u.kind === "archer",
    )!;
    const enemies = battle.store.units.filter((u) => u.team === 1);
    archer.x = 480;
    archer.y = 800;
    enemies[0].x = 480;
    enemies[0].y = 600;
    enemies[1].x = 480;
    enemies[1].y = 640;
    archer.target = enemies[0].id;
    archer.thinkAt = 0;
    battle.step();
    expect(archer.target).not.toBe(enemies[0].id);
    const target = battle.store.require(archer.target);
    expect(
      Math.hypot(target.x - archer.x, target.y - archer.y),
    ).toBeLessThanOrEqual(archer.stats.range + target.stats.radius);
    expect(archer.attackAt).toBeGreaterThan(battle.time);
  });
  it.each([0, 1] as const)(
    "team %s: preserves rows, stays behind its screen and honors terrain-adjusted range",
    (team) => {
      const battle = new BattleEngine({
        ...trialSetup("A", "warrior", 1),
        enemies: [
          { kind: "infantry", count: 16 },
          { kind: "archer", count: 16 },
        ],
      });
      const guard = battle.store.units.find(
        (u) => u.team === team && !u.hero && u.kind === "infantry",
      )!;
      const enemy = battle.store.units.find(
        (u) => u.team !== team && !u.hero && u.kind === "infantry",
      )!;
      const squad = battle.squads.find(
        (s) => s.team === team && s.kind === "archer",
      )!;
      const direction = team === 0 ? 1 : -1;
      for (const terrainId of ["plains", "forest", "highland"] as const) {
        const terrain = new BattleTerrain(terrainId);
        const x = terrainId === "highland" && team === 1 ? 600 : 300;
        const y = team === 0 ? 600 : 500;
        for (const u of battle.store.units) u.target = -1;
        guard.x = x;
        guard.y = y;
        guard.target = enemy.id;
        enemy.x = x;
        enemy.y = y - direction * 14;
        squad.x = x;
        squad.y = y + direction * 200;
        for (const uid of squad.members) {
          const u = battle.store.require(uid);
          u.x = x + u.slotX;
          u.y = y + direction * 100 + u.slotY;
        }
        const before = battle.store.units.map((u) => ({
          x: u.x,
          y: u.y,
          ...u.stats,
        }));
        const goal = rangedSupportPositions(
          locateSquads(battle.squads, battle.store),
          battle.store,
          terrain,
        ).get(squad.id)!;
        expect((goal.y - guard.y) * direction).toBeGreaterThanOrEqual(
          B.archerRetreatDistance,
        );
        for (const uid of squad.members) {
          const u = battle.store.require(uid);
          expect(
            Math.hypot(goal.x + u.slotX - enemy.x, goal.y + u.slotY - enemy.y),
          ).toBeLessThanOrEqual(terrain.attackRange(u));
        }
        expect(
          battle.store.units.map((u) => ({ x: u.x, y: u.y, ...u.stats })),
        ).toEqual(before);
        enemy.hp = 0;
        expect(
          rangedSupportPositions(
            locateSquads(battle.squads, battle.store),
            battle.store,
            terrain,
          ).has(squad.id),
        ).toBe(false);
        enemy.hp = enemy.stats.hp;
      }
    },
  );
  it.each(["standard", "shieldWall", "archerGuard"] as const)(
    "%s: real mixed-army combat receives early archer damage without changing HP, speed or enemy AI",
    (formation) => {
      const battle = new BattleEngine({
        ...trialSetup("A", "warrior", 1, { showcase: true, loadout: "line" }),
        formation,
      });
      let firstMelee: number | null = null,
        firstArrow: number | null = null;
      const shooters = new Set<number>();
      battle.events.subscribe((e) => {
        if (
          e.type !== "damage" ||
          !e.observation ||
          e.observation.source.team !== 0 ||
          e.observation.source.hero
        )
          return;
        if (e.observation.source.kind === "archer") {
          firstArrow ??= e.time;
          shooters.add(e.sourceId!);
        } else firstMelee ??= e.time;
      });
      for (let tick = 0; tick < B.hz * 12 && !battle.result; tick++)
        battle.step();
      expect(firstMelee).not.toBeNull();
      expect(firstArrow).not.toBeNull();
      expect(firstArrow! - firstMelee!).toBeLessThan(4);
      expect(shooters.size).toBeGreaterThanOrEqual(12);
      expect(battle.store.units).toHaveLength(205);
    },
  );
});
