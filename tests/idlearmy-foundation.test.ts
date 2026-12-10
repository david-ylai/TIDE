import { afterEach, describe, expect, it, vi } from "vitest";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import type { ArmyBattleSetup } from "../src/idlearmy/battle/contracts";
import {
  initialFormation,
  type FormationProgress,
} from "../src/idlearmy/progression";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { idleArmyRules } from "../src/idlearmy/data/foundation";
import { prototypeBattleHz } from "../src/idlearmy/data/prototype-battle-rules";
import { idleArmyRuntime } from "../src/idlearmy/battle/runtime";
import { formationQuality } from "../src/idlearmy/progression";
import { BattleRenderer } from "../src/expedition/rendering/renderer";
import { simulatedCanvas } from "./fixtures/simulated-canvas";

const limit = idleArmyRules.battleSeconds * prototypeBattleHz;
const { resolveCollisions } = idleArmyRuntime.kernel.collision;
function withLine(patch: Partial<FormationProgress>): ArmyBattleSetup {
  const setup = sandboxSetup("contact");
  const [blue, red] = setup.armies;
  return {
    ...setup,
    armies: [
      {
        ...blue,
        progress: {
          ...blue.progress,
          formations: [{ ...initialFormation("line", "infantry"), ...patch }],
        },
      },
      red,
    ],
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("IDLEARMY V4 combat foundation", () => {
  it("deploys two armies, one real officer per formation, and full-health individual soldiers", () => {
    const battle = new ArmyBattle(sandboxSetup("contact"));
    expect(battle.store.units).toHaveLength(44);
    expect(battle.store.alive).toEqual([22, 22]);
    expect(new Set(battle.store.units.map((u) => u.id)).size).toBe(44);
    expect(battle.store.units.some((u) => u.hero)).toBe(false);
    expect(battle.view.setup.hero).toBeUndefined();
    for (const [side, army] of battle.armies.entries()) {
      expect(army.formations).toHaveLength(2);
      for (const f of army.formations) {
        expect(f.soldiers).toHaveLength(10);
        expect(f.officer.role).toBe("officer");
        expect(f.units.filter((u) => u.leader)).toEqual([f.officer]);
        expect(
          f.units.every(
            (u) =>
              u.armyId === army.id &&
              u.formationId === f.progress.id &&
              u.team === side &&
              u.hp === u.stats.hp &&
              u.stats.interval > 0,
          ),
        ).toBe(true);
        expect(f.intent(battle.regimentalFormation.commands).heading).toBe(
          side === 0 ? 0 : Math.PI,
        );
      }
    }
  });

  it.each([
    { tier: "normal", soldierCount: 20, level: 30 },
    { tier: "advanced", soldierCount: 25, level: 10 },
  ] as const)(
    "accepts cap for $tier, with an officer outside the soldier count",
    (progress) => {
      const policy = vi.fn(sandboxSetup("contact").policies.unitProfile);
      const battle = new ArmyBattle({
        ...withLine(progress),
        policies: { unitProfile: policy },
      });
      expect(battle.armies[0].formations[0].units).toHaveLength(
        progress.soldierCount + 1,
      );
      const baseStats = battle.configuration.rules.unitProfiles.infantry;
      expect(policy).toHaveBeenCalledWith(
        expect.objectContaining(progress),
        "officer",
        0,
        baseStats,
      );
      expect(policy).toHaveBeenCalledWith(
        expect.objectContaining(progress),
        "soldier",
        0,
        baseStats,
      );
    },
  );

  it.each([
    { tier: "normal", soldierCount: 21 },
    { tier: "normal", level: 31 },
    { tier: "advanced", soldierCount: 26 },
    { tier: "advanced", level: 11 },
    { soldierCount: 9 },
  ] as const)("rejects invalid formation limits (%j)", (progress) => {
    expect(() => new ArmyBattle(withLine(progress))).toThrow(
      /Invalid formation/,
    );
  });

  it("rejects 41 player formations, invalid terrain spawns and overlapping deployments", () => {
    const setup = sandboxSetup("contact"),
      [blue, red] = setup.armies;
    const tooMany = Array.from({ length: 41 }, (_, i) =>
      initialFormation(String(i), "infantry"),
    );
    expect(
      () =>
        new ArmyBattle({
          ...setup,
          armies: [
            { ...blue, progress: { ...blue.progress, formations: tooMany } },
            red,
          ],
        }),
    ).toThrow(/formation limit/);
    expect(
      () =>
        new ArmyBattle({
          ...setup,
          scene: { terrain: "bridge" },
          armies: [
            {
              ...blue,
              positions: { ...blue.positions, line: { x: 280, y: 530 } },
            },
            red,
          ],
        }),
    ).toThrow(/Blocked/);
    expect(
      () =>
        new ArmyBattle({
          ...setup,
          armies: [
            {
              ...blue,
              positions: { ...blue.positions, support: blue.positions.line },
            },
            red,
          ],
        }),
    ).toThrow(/Overlapping/);
  });

  it("an officer and a soldier can die independently; survivors march and deal damage, with full redeployment", () => {
    const original = sandboxSetup("contact");
    const [blue, red] = original.armies;
    const frozen = Object.freeze({
      ...blue.progress,
      formations: Object.freeze(
        blue.progress.formations.map((f) => Object.freeze({ ...f })),
      ),
    });
    const setup: ArmyBattleSetup = {
      ...original,
      armies: [{ ...blue, progress: frozen }, red],
    };
    const snapshot = structuredClone(frozen);
    const battle = new ArmyBattle(setup);
    const line = battle.armies[0].formations[0],
      [casualty, survivor] = line.soldiers;
    const initialY = survivor.y;
    expect(line.commandMode).toBe("officer");
    battle.store.hurt(line.officer, line.officer.hp, 0);
    battle.store.hurt(casualty, casualty.hp, 0);
    expect(line.officer.state).toBe("dead");
    expect(line.commandMode).toBe("fallback");
    expect(casualty.state).toBe("dead");
    expect(survivor.hp).toBe(survivor.stats.hp);
    expect(battle.store.alive[0]).toBe(20);
    let hits = 0;
    battle.events.subscribe((e) => {
      if (
        e.type === "damage" &&
        e.sourceId !== null &&
        line.soldiers.some((u) => u.id === e.sourceId)
      )
        hits++;
    });
    for (let i = 0; i < 260 && hits === 0 && !battle.result; i++) battle.step();
    expect(survivor.y).toBeLessThan(initialY);
    expect(hits).toBeGreaterThan(0);
    expect(battle.armies[0].formations[0]).toBe(line);
    expect(line.officer.state).toBe("dead");
    expect(frozen).toEqual(snapshot);
    const next = new ArmyBattle(setup).armies[0].formations[0];
    expect(next.officer).not.toBe(line.officer);
    expect(next.officer.hp).toBe(next.officer.stats.hp);
    expect(next.commandMode).toBe("officer");
    expect(next.soldiers.every((u) => u.hp === u.stats.hp)).toBe(true);
    expect(next.progress).toEqual(line.progress);
  });

  it("classifies confirmed quality intervals without applying a stat or equipment curve", () => {
    expect(
      [1, 10, 11, 20, 21, 30].map((level) =>
        formationQuality({ tier: "normal", level }),
      ),
    ).toEqual([1, 1, 2, 2, 3, 3]);
    expect(
      [1, 10].map((level) => formationQuality({ tier: "advanced", level })),
    ).toEqual([4, 4]);
  });

  it("removes participant lane coordination when only that formation loses its officer", () => {
    const battle = new ArmyBattle(sandboxSetup("timeLimit"));
    const [line, support] = battle.armies[0].formations;
    const lateralOffset = () => {
      const c = battle.regimentalFormation.commands.get(
        support.officer.regimentId!,
      )!;
      const [enemy] = battle.armies[1].formations;
      const nearest = enemy.units.reduce((a, b) =>
        Math.hypot(a.x - c.center.x, a.y - c.center.y) <
        Math.hypot(b.x - c.center.x, b.y - c.center.y)
          ? a
          : b,
      );
      return (
        (c.front.x - nearest.x) * Math.cos(c.heading) +
        (c.front.y - nearest.y) * Math.sin(c.heading)
      );
    };
    battle.step();
    expect(Math.abs(lateralOffset())).toBeGreaterThan(1);
    battle.store.hurt(support.officer, support.officer.hp, battle.time);
    battle.step();
    expect(lateralOffset()).toBeCloseTo(0);
    expect(line.commandMode).toBe("officer");
    expect(support.commandMode).toBe("fallback");
    expect(support.soldiers.every((u) => u.hp > 0)).toBe(true);
  });

  it("uses prototype soft contact for opposing soldiers without replacing the V3 solver defaults", () => {
    const prepare = () => {
      const battle = new ArmyBattle(sandboxSetup("timeLimit"));
      const [a, b] = battle.armies.map(
        (army) => army.formations[0].soldiers[0],
      );
      for (const u of battle.store.units)
        if (u !== a && u !== b) battle.store.hurt(u, u.hp, 0);
      const radius = a.stats.radius + b.stats.radius;
      Object.assign(a, { x: 480 - radius * 0.45, y: 560 });
      Object.assign(b, { x: 480 + radius * 0.45, y: 560 });
      return {
        battle,
        separation: () => Math.hypot(a.x - b.x, a.y - b.y) / radius,
      };
    };
    const soft = prepare(),
      legacy = prepare();
    soft.battle.step();
    expect(soft.separation()).toBeCloseTo(0.9);
    resolveCollisions(
      legacy.battle.store,
      legacy.battle.index,
      legacy.battle.terrain,
    );
    expect(legacy.separation()).toBeCloseTo(1);
  });

  it("evaluates weighted HP and stops at precisely 120 simulation seconds", () => {
    const setup = sandboxSetup("timeLimit");
    const battle = new ArmyBattle({
      ...setup,
      policies: {
        unitProfile: (progress, role, side) => ({
          ...setup.policies.unitProfile(progress, role, side),
          basePower: role === "officer" ? 4 : 2,
        }),
      },
    });
    const friend = battle.armies[0].formations[0];
    battle.store.hurt(friend.officer, friend.officer.hp / 2, 0);
    battle.store.hurt(friend.soldiers[0], friend.soldiers[0].hp, 0);
    expect(battle.powers).toEqual([44, 24]);
    while (battle.tick < limit - 1) battle.step();
    expect(battle.result).toBeNull();
    battle.step();
    expect(battle.result).toEqual({
      reason: "timeLimit",
      resolution: "winner",
      winnerArmyId: "blue",
      remainingPower: [44, 24],
      seconds: 120,
    });
    battle.step();
    expect(battle.tick).toBe(limit);
  });

  it("allows elimination before the cap, and keeps ties unresolved without an explicit policy", () => {
    const setup = sandboxSetup("timeLimit");
    const battle = new ArmyBattle(setup);
    for (const u of battle.armies[1].formations.flatMap((f) => f.units))
      battle.store.hurt(u, u.hp, 0);
    battle.step();
    expect(battle.result).toMatchObject({
      reason: "elimination",
      winnerArmyId: "blue",
      seconds: 0.05,
    });
    const [blue, red] = setup.armies;
    const symmetric: ArmyBattleSetup = {
      ...setup,
      armies: [
        {
          ...blue,
          progress: {
            ...blue.progress,
            formations: blue.progress.formations.slice(0, 1),
          },
        },
        red,
      ],
    };
    const tie = new ArmyBattle(symmetric);
    for (let i = 0; i < limit; i++) tie.step();
    expect(tie.result).toMatchObject({
      reason: "timeLimit",
      resolution: "unresolved",
      winnerArmyId: null,
    });

    const callback = vi.fn(() => "draw" as const);
    const configured = new ArmyBattle({
      ...symmetric,
      policies: { ...symmetric.policies, resolveTie: callback },
    });
    for (const u of configured.store.units) configured.store.hurt(u, u.hp, 0);
    configured.step();
    expect(callback).toHaveBeenCalledWith("elimination");
    expect(configured.result).toMatchObject({
      resolution: "draw",
      winnerArmyId: null,
    });
    expect(
      configured.requestArmySkill({ armyId: "blue", skillId: "unimplemented" }),
    ).toBe(false);
  });

  it("does not promote the early-elimination draft to a default battle rule", () => {
    const setup = sandboxSetup("timeLimit");
    const battle = new ArmyBattle({
      ...setup,
      policies: { unitProfile: setup.policies.unitProfile },
    });
    for (const u of battle.armies[1].formations[0].units)
      battle.store.hurt(u, u.hp, 0);
    battle.step();
    expect(battle.result).toBeNull();
    for (let i = 1; i < limit; i++) battle.step();
    expect(battle.result).toMatchObject({
      reason: "timeLimit",
      winnerArmyId: "blue",
      seconds: 120,
    });
  });

  it("draws every living individual without a hero at all five LODs", () => {
    const context = new Proxy(
      {},
      { get: (_target, key) => (key === "canvas" ? {} : () => undefined) },
    );
    const makeCanvas = () => simulatedCanvas(context, 900, 650);
    vi.stubGlobal("document", { createElement: makeCanvas });
    const battle = new ArmyBattle(sandboxSetup("contact"));
    const officer = battle.armies[0].formations[0].officer;
    battle.store.hurt(officer, officer.hp, 0);
    const renderer = new BattleRenderer(
      makeCanvas() as unknown as HTMLCanvasElement,
    );
    const draw = vi.spyOn(renderer.cache, "draw").mockImplementation(() => {});
    const live = battle.store.units.filter((u) => u.hp > 0).map((u) => u.id);
    for (const lod of [0, 1, 2, 3, 4] as const) {
      draw.mockClear();
      renderer.render(battle.view, false, lod);
      expect(
        draw.mock.calls.filter((c) => c[1].hp > 0).map((c) => c[1].id),
      ).toEqual(live);
      expect(renderer.audit).toMatchObject({
        liveSoldiers: 43,
        drawnSoldiers: 43,
        drawnHero: 0,
      });
    }
  });
});
