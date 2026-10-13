import { describe, expect, it, vi } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  formationHalfWidth,
  formationLayout,
} from "../src/expedition/battle/formation-layout";
import { pikeSupportPositions } from "../src/expedition/battle/pike-support";
import { locateSquads } from "../src/expedition/battle/squad-tactics";
import { expeditionBalance as B, troops } from "../src/expedition/data/balance";
import {
  flowSample,
  formationGeometry,
  flowChecks,
  type FlowRun,
} from "../scripts/flow-metrics";
import type {
  BattleSetup,
  FormationId,
  UnitKind,
} from "../src/expedition/model";

function setup(
  count: number,
  formation: FormationId = "standard",
  kind?: UnitKind,
): BattleSetup {
  return {
    roster: Array.from({ length: count }, (_, id) => ({
      id,
      kind:
        kind ??
        (id < count * 0.3
          ? "infantry"
          : id < count * 0.5
            ? "spearman"
            : id < count * 0.9
              ? "archer"
              : "cavalry"),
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
}

describe("Flow round 6: non-overlapping, force-sized deployment", () => {
  for (const formation of ["standard", "shieldWall", "archerGuard"] as const)
    it.each([160, 440, 1040])(
      `${formation}: %i real soldiers fit without compressed squads`,
      (count) => {
        const engine = new BattleEngine(setup(count, formation));
        const geometry = formationGeometry(engine, 0);
        const layout = formationLayout(engine.squads, 0, formation);
        expect(geometry.squadOverlaps).toBe(0);
        expect(engine.store.alive[0]).toBe(count);
        expect(layout.width).toBeLessThanOrEqual(
          B.width * B.formationMaxWidthRatio,
        );
        const units = engine.store.units.filter((u) => !u.hero && u.team === 0);
        for (const unit of units) {
          expect(engine.terrain.isFree(unit, unit.stats.radius)).toBe(true);
          expect(unit.stats).toEqual(troops[unit.kind]);
        }
        if (count >= 600)
          expect(geometry.frontWidth).toBeGreaterThanOrEqual(B.width * 0.8);
      },
    );
  it.each(["infantry", "spearman", "archer", "cavalry"] as const)(
    "1200 %s also fit inside the battlefield",
    (kind) => {
      const engine = new BattleEngine(setup(1200, "standard", kind));
      expect(formationGeometry(engine, 0).squadOverlaps).toBe(0);
      expect(
        engine.store.units
          .filter((u) => u.team === 0 && !u.hero)
          .every((u) => engine.terrain.isFree(u, u.stats.radius)),
      ).toBe(true);
    },
  );
  it("uses identical deployment geometry for both teams", () => {
    const config = setup(440);
    config.enemies = (
      ["infantry", "spearman", "archer", "cavalry"] as const
    ).map((kind) => ({
      kind,
      count: config.roster.filter((u) => u.kind === kind).length,
    }));
    const engine = new BattleEngine(config);
    const friendly = engine.squads.filter((s) => s.team === 0);
    const enemies = engine.squads.filter((s) => s.team === 1);
    expect(enemies.length).toBe(friendly.length);
    for (let i = 0; i < friendly.length; i++) {
      expect(enemies[i].x).toBeCloseTo(friendly[i].x);
      expect(enemies[i].y).toBeCloseTo(B.height - friendly[i].y);
    }
  });
  it("clamps the anchor using the formation's real half width", () => {
    const engine = new BattleEngine(setup(1040));
    engine.formation.anchors[0].x = 0;
    engine.step();
    const inset = formationHalfWidth(engine.squads, 0) + B.formationInset;
    expect(engine.formation.anchors[0].x).toBeGreaterThanOrEqual(inset);
    expect(engine.formation.anchors[0].x).toBeLessThanOrEqual(B.width - inset);
  });
});

describe("Flow round 6: second-rank pike support", () => {
  it("all-ranged remnants reacquire enemies behind them instead of marching off-map", () => {
    const config = setup(16, "standard", "archer");
    config.enemies = [{ kind: "archer", count: 16 }];
    const engine = new BattleEngine(config);
    for (const squad of engine.squads) {
      squad.y = squad.team === 0 ? 100 : 1000;
      engine.formation.anchors[squad.team].y = squad.y - squad.home!.y;
      for (const id of squad.members) {
        const unit = engine.store.require(id);
        unit.y = squad.y + unit.slotY;
      }
    }
    const friendly = engine.store.units.find((u) => u.team === 0 && !u.hero)!;
    const enemy = engine.store.units.find((u) => u.team === 1)!;
    for (let i = 0; i < B.hz * 2; i++) engine.step();
    expect(friendly.y).toBeGreaterThan(120);
    expect(enemy.y).toBeLessThan(980);
    expect(
      engine.formation.anchors.every(
        (a) => a.y >= B.formationInset && a.y <= B.height - B.formationInset,
      ),
    ).toBe(true);
  });
  it.each([0, 1] as const)(
    "team %i closes behind a fighting screen without global spatial queries",
    (team) => {
      const config = setup(32);
      config.roster = config.roster.map((u, i) => ({
        ...u,
        kind: i < 16 ? "infantry" : "spearman",
      }));
      config.enemies = [
        { kind: "infantry", count: 16 },
        { kind: "spearman", count: 16 },
      ];
      const engine = new BattleEngine(config);
      const direction = team === 0 ? 1 : -1;
      const guard = engine.store.units.find(
        (u) => u.team === team && !u.hero && u.kind === "infantry",
      )!;
      const enemy = engine.store.units.find((u) => u.team !== team && !u.hero)!;
      const pikes = engine.squads.find(
        (s) => s.team === team && s.kind === "spearman",
      )!;
      guard.x = pikes.x;
      guard.y = pikes.y - 60 * direction;
      enemy.x = guard.x;
      enemy.y = guard.y - 14 * direction;
      guard.target = enemy.id;
      const nearby = vi.spyOn(engine.index, "nearby");
      const before = engine.store.units.map((u) => [u.x, u.y, u.hp]);
      const goal = pikeSupportPositions(
        locateSquads(engine.squads, engine.store),
        engine.store,
      ).get(pikes.id)!;
      expect(goal).toBeDefined();
      expect((goal.y - guard.y) * direction).toBeCloseTo(B.pikeSupportOffset);
      expect((goal.y - pikes.y) * direction).toBeLessThan(0);
      expect(nearby).not.toHaveBeenCalled();
      expect(engine.store.units.map((u) => [u.x, u.y, u.hp])).toEqual(before);
    },
  );
  it("does not pursue distant, dead or non-fighting screens", () => {
    const engine = new BattleEngine(setup(160));
    expect(
      pikeSupportPositions(
        locateSquads(engine.squads, engine.store),
        engine.store,
      ).size,
    ).toBe(0);
  });
  it("replays medium battles exactly without any new random choice", () => {
    const a = new BattleEngine(setup(160)),
      b = new BattleEngine(setup(160));
    for (let i = 0; i < B.hz * 12; i++) {
      a.step();
      b.step();
    }
    expect(a.result).toEqual(b.result);
    expect(a.store.units.map((u) => [u.x, u.y, u.hp, u.target])).toEqual(
      b.store.units.map((u) => [u.x, u.y, u.hp, u.target]),
    );
  });
});

describe("Flow diagnosis stays honest and read-only", () => {
  it("reuses explicit query buffers without leaking them into ordinary query results", () => {
    const engine = new BattleEngine(setup(16));
    const enemy = engine.store.units.find((u) => u.team === 1)!;
    const original = engine.index.nearby(enemy.x, enemy.y, 10, 1);
    const scratch: typeof original = [];
    expect(engine.index.nearby(enemy.x, enemy.y, 10, 1, scratch)).toBe(scratch);
    expect(scratch).toEqual(original);
    engine.index.nearby(0, 0, 1, 1, scratch);
    expect(scratch).toHaveLength(0);
    expect(original).toContain(enemy);
    engine.store.hurt(enemy, 1000, 0);
    engine.index.rebuild(engine.store.units);
    expect(engine.index.nearby(enemy.x, enemy.y, 10, 1)).not.toContain(enemy);
  });
  it("squared-distance searches select the same targets as the original distance scoring", () => {
    const engine = new BattleEngine({
      ...setup(160),
      enemies: [
        { kind: "infantry", count: 100 },
        { kind: "archer", count: 60 },
      ],
    });
    for (const unit of engine.store.units) {
      unit.x = 30 + ((unit.id * 137) % 890);
      unit.y = 30 + ((unit.id * 83) % 1060);
    }
    engine.index.rebuild(engine.store.units);
    for (const unit of engine.store.units)
      for (const radius of [14, 36, 115, 185, 2000])
        for (const prefer of [false, true]) {
          let score = Infinity;
          let expected: number | undefined;
          for (const enemy of engine.index.nearby(
            unit.x,
            unit.y,
            radius,
            unit.team === 0 ? 1 : 0,
          )) {
            const distance = Math.hypot(enemy.x - unit.x, enemy.y - unit.y);
            const candidate =
              distance * (prefer && enemy.kind === "archer" ? 0.75 : 1);
            if (distance <= radius && candidate < score) {
              score = candidate;
              expected = enemy.id;
            }
          }
          expect(engine.index.nearest(unit, radius, prefer)?.id).toBe(expected);
        }
  });
  it("records zero-contact idle troops and opening overlaps without changing units", () => {
    const engine = new BattleEngine(setup(160));
    const before = engine.store.units.map((u) => [u.x, u.y, u.hp, u.target]);
    const sample = flowSample(engine, 0);
    expect(sample.contact).toBe(0);
    expect(sample.total).toBe(160);
    expect(sample.formationIntegrity).toBe(1);
    expect(sample.squadOverlaps).toBe(0);
    expect(engine.store.units.map((u) => [u.x, u.y, u.hp, u.target])).toEqual(
      before,
    );
  });
  it("fails the original quantitative gates for absent pike support and sparse contact", () => {
    const engine = new BattleEngine(setup(160));
    const sample = flowSample(engine, 0);
    const run: FlowRun = {
      id: 4,
      input: { n: 120, stage: 15, mix: "std", formation: "standard" },
      opening: { soldiers: 160, geometry: formationGeometry(engine, 0) },
      result: {
        seconds: 180,
        reason: "timeout",
        alive: [160, 16],
        stallWindows: 10,
      },
      samples: [
        { time: 15, sides: [sample, flowSample(engine, 1)], deaths: 0 },
      ],
      damage: {},
      perSoldierDamage: {},
      realSeconds: 0,
    };
    const checks = flowChecks([run]);
    expect(checks.find((c) => c.name.includes("mean contact"))?.pass).toBe(
      false,
    );
    expect(checks.find((c) => c.name.includes("pike/infantry"))?.pass).toBe(
      false,
    );
  });
});
