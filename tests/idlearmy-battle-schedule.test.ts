import { describe, expect, it, vi } from "vitest";
import { DecisionSchedule, type DecisionIntervals, type DecisionLayer } from "../src/battle-core/decision-schedule";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { compareSnapshot, contactSetup, snapshot } from "./fixtures/idlearmy-contact";

function measureDecisions(intervals: DecisionIntervals) {
  const battle = new ArmyBattle({ ...contactSetup(), decisionIntervals: intervals });
  const counts = { targeting: 0, formationTactics: 0, pathPlanning: 0 };
  const resolved = new Set<number>(), deaths = new Set<number>();
  const combat = vi.spyOn(battle.combat, "tick");
  const fixed = { movement: 0, collision: 0, result: 0 };
  const observer = {
    begin(phase: string) {
      if (phase === "movement" || phase === "collision" || phase === "result") fixed[phase]++;
    },
    end() {},
    decision(layer: DecisionLayer) { counts[layer]++; },
  };
  for (let i = 0; i < 100; i++) {
    battle.step(false, observer);
    expect(battle.tick).toBe(i + 1);
    for (const event of battle.events.gameplay) {
      if (event.type === "impactResolved") {
        expect(resolved.has(event.impactId)).toBe(false);
        expect(event.tick).toBe(event.dueTick);
        resolved.add(event.impactId);
      } else if (event.type === "death") {
        expect(deaths.has(event.targetId!)).toBe(false);
        deaths.add(event.targetId!);
      }
    }
  }
  expect(resolved.size).toBeGreaterThan(0);
  expect(deaths.size).toBe(battle.store.dead[0] + battle.store.dead[1]);
  expect(combat).toHaveBeenCalledTimes(100);
  expect(fixed).toEqual({ movement: 100, collision: 100, result: 200 });
  return counts;
}

describe("R010 layered decision scheduling", () => {
  it("preserves every default tick with explicit one-tick decision windows", () => {
    const setup = contactSetup();
    const original = new ArmyBattle(setup);
    const explicit = new ArmyBattle({
      ...setup, decisionIntervals: { targeting: 1, formationTactics: 1, pathPlanning: 1 },
    });
    while (!original.result && original.tick < 650) {
      original.step();
      explicit.step();
      compareSnapshot(snapshot(explicit), snapshot(original), `default tick ${original.tick}`);
    }
    expect(original.tick).toBe(464);
    expect(original.result?.reason).toBe("elimination");
  });

  it("uses independently configurable windows and reduces decision calls without dropping combat ticks", () => {
    expect(() => new DecisionSchedule({ targeting: 0 })).toThrow("Invalid decision interval");
    const windows = new DecisionSchedule({ targeting: 3, formationTactics: 5, pathPlanning: 7 });
    windows.startTick(7);
    expect([windows.due("targeting"), windows.due("formationTactics"), windows.due("pathPlanning")]).toEqual([true, false, false]);
    windows.startTick(8);
    expect([windows.due("targeting"), windows.due("formationTactics"), windows.due("pathPlanning")]).toEqual([false, false, true]);
    const regular = measureDecisions({});
    const slowed = measureDecisions({ targeting: 9, formationTactics: 53, pathPlanning: 47 });
    for (const layer of Object.keys(regular) as DecisionLayer[])
      expect(slowed[layer], layer).toBeLessThan(regular[layer]);
    console.info("R010 calls across 100 fixed ticks:", { regular, slowed });
  });

  it("reacquires a dead unit and extinct formation before the next window", () => {
    const battle = new ArmyBattle({
      ...contactSetup(), decisionIntervals: { targeting: 99, formationTactics: 99, pathPlanning: 99 },
    });
    battle.step();
    const formation = battle.armies[0].formations[0];
    const unit = formation.officer;
    const command = battle.regimentalFormation.commands.get(unit.regimentId!)!;
    const doomed = battle.squads[command.targetSquad!];
    expect(doomed.team).toBe(1);
    unit.target = doomed.members[0];
    for (const id of doomed.members) {
      const target = battle.store.require(id);
      battle.store.hurt(target, target.hp, battle.time);
    }
    const calls = vi.fn();
    battle.step(false, { begin() {}, end() {}, decision: calls });
    expect(battle.tick).toBe(2);
    expect(command.targetSquad).toBeDefined();
    expect(command.targetSquad).not.toBe(doomed.id);
    expect(unit.target < 0 || battle.store.require(unit.target).hp > 0).toBe(true);
    for (const layer of ["targeting", "formationTactics", "pathPlanning"])
      expect(calls).toHaveBeenCalledWith(layer, 2);
  });

  it("defers valid highland routes but replans a blocked segment or changed target immediately", () => {
    const setup = contactSetup();
    const battle = new ArmyBattle({ ...setup, scene: { ...setup.scene, highlandId: "single-rear" } });
    const { navigation } = battle.terrain;
    const decisions = new DecisionSchedule({ pathPlanning: 9 });
    const from = { x: 170, y: 650 }, across = { x: 850, y: 400 };
    const original = navigation.route("squad", from, { x: 230, y: 650 }, 16, decisions, 4);
    expect(navigation.searches).toBe(1);
    decisions.startTick(2);
    const deferred = navigation.route("squad", from, { x: 550, y: 650 }, 16, decisions, 4);
    expect(deferred).toBe(original);
    expect(navigation.searches).toBe(1);
    expect(navigation.clear(from, across, 16)).toBe(false);
    const rerouted = navigation.route("squad", from, across, 16, decisions, 4);
    expect(navigation.searches).toBe(2);
    expect(rerouted.length).toBeGreaterThan(2);
    for (let i = 1; i < rerouted.length; i++)
      expect(navigation.clear(rerouted[i - 1], rerouted[i], 16)).toBe(true);
    navigation.route("squad", from, across, 16, decisions, 5);
    expect(navigation.searches).toBe(3);
  });

  it("keeps a highland target on off-window ticks and immediately replaces it if killed", () => {
    const setup = contactSetup();
    const battle = new ArmyBattle({
      ...setup, scene: { ...setup.scene, highlandId: "single-rear" },
      decisionIntervals: { targeting: 99, pathPlanning: 99 },
      policies: {
        ...setup.policies,
        unitProfile: (formation, role, side) => {
          const profile = setup.policies.unitProfile(formation, role, side);
          return { ...profile, stats: { ...profile.stats, speed: 0 } };
        },
      },
    });
    const archer = battle.armies[0].formations[1].officer;
    const [first, backup] = battle.armies[1].formations[0].soldiers;
    for (const unit of battle.store.units) {
      if (unit === archer || unit === first || unit === backup) unit.cooldown = Infinity;
      else battle.store.hurt(unit, unit.hp, 0);
    }
    Object.assign(archer, { x: 260, y: 600 });
    Object.assign(first, { x: 260, y: 490 });
    Object.assign(backup, { x: 310, y: 470 });
    const raised = vi.fn();
    const observer = { begin() {}, end() {}, decision: raised };
    battle.step(false, observer);
    expect(archer.target).toBe(first.id);
    battle.step(false, observer);
    expect(archer.target).toBe(first.id);
    expect(raised).not.toHaveBeenCalledWith("targeting", 2);
    battle.store.hurt(first, first.hp, battle.time);
    battle.step(false, observer);
    expect(archer.target).toBe(backup.id);
    expect(raised).toHaveBeenCalledWith("targeting", 3);
  });
});

describe("R011 120-second battle limit", () => {
  it("resolves the last tick's hit before comparing absolute remaining power", () => {
    const setup = sandboxSetup("timeLimit");
    const battle = new ArmyBattle({
      ...setup,
      policies: {
        ...setup.policies,
        unitProfile: (formation, role, side) => ({
          ...setup.policies.unitProfile(formation, role, side), basePower: side ? 2 : 1,
        }),
      },
    });
    for (let i = 0; i < 2399; i++) battle.step();
    expect(battle.tick).toBe(2399);
    expect(battle.result).toBeNull();
    expect(battle.powers).toEqual([22, 22]);
    const source = battle.armies[0].formations[0].officer;
    const target = battle.armies[1].formations[0].officer;
    battle.combat.impacts.push({
      id: 400, source: source.id, target: target.id, kind: "arrow", team: 0,
      at: battle.time + 1 / battle.hz, created: battle.time, createdTick: 2399, dueTick: 2400,
      sessionId: battle.sessionId, originX: source.x, originY: source.y,
      x: target.x, y: target.y, radius: 0, damage: 1_000,
    });
    // A timeout before processing combat would settle this fixture as a tie.
    battle.step();
    expect(battle.tick).toBe(2400);
    expect(battle.result).toEqual({
      reason: "timeLimit", resolution: "winner", winnerArmyId: "blue",
      remainingPower: [22, 20], seconds: 120,
    });
    expect(battle.events.gameplay.filter(e => e.type === "impactResolved"))
      .toEqual([expect.objectContaining({ impactId: 400, tick: 2400, dueTick: 2400 })]);
    expect(target.hp).toBe(0);
    const result = battle.result, last = snapshot(battle);
    for (let i = 0; i < 4; i++) battle.step();
    expect(battle.result).toBe(result);
    compareSnapshot(snapshot(battle), last, "after timeout");
  });

  it("calls the injected tie policy exactly once without changing the default rule", () => {
    const setup = sandboxSetup("timeLimit");
    const resolveTie = vi.fn(() => "unresolved" as const);
    const battle = new ArmyBattle({
      ...setup, policies: {
        ...setup.policies, resolveTie,
        unitProfile: (formation, role, side) => ({
          ...setup.policies.unitProfile(formation, role, side), basePower: side ? 2 : 1,
        }),
      },
    });
    for (let i = 0; i < 2405; i++) battle.step();
    expect(battle.tick).toBe(2400);
    expect(resolveTie).toHaveBeenCalledExactlyOnceWith("timeLimit");
    expect(battle.result?.resolution).toBe("unresolved");
  });
});
