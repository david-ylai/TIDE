import { describe, expect, it } from "vitest";
import type { GameplayEvent } from "../src/battle-core/events";
import { rngAlgorithmVersion, SeededRng } from "../src/battle-core/seeded-rng";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { defaultBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { parseBattleScenario } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { runHeadless } from "../src/idlearmy/battle/headless";
import { sandboxScenario, sandboxSetup } from "../src/idlearmy/data/sandbox";
import { snapshot } from "./fixtures/idlearmy-contact";

function record(battle: ArmyBattle) {
  const events: GameplayEvent[] = [];
  const unsubscribe = battle.events.subscribe(event => events.push(event));
  return { events, unsubscribe };
}

function before(battle: ArmyBattle, stop: () => boolean) {
  for (let i = 0; i < 80 && !stop(); i++) battle.step();
  expect(stop()).toBe(true);
}

describe("R015 versioned battle settings", () => {
  it("injects alternate profiles, terrain, capacity and power without mutating other battles", () => {
    const standard = new ScenarioBattle(sandboxScenario("contact")).battle;
    const probe = new ScenarioBattle(sandboxScenario("seedProbe")).battle;
    expect(standard.configuration.version).toBe("prototype-v1");
    expect(probe.configuration.version).toBe("prototype-seed-probe-v1");
    expect(standard.configuration.rulesVersion).toBe(probe.configuration.rulesVersion);
    const stockOfficer = standard.armies[0].formations[0].officer;
    const modifiedOfficer = probe.armies[0].formations[0].officer;
    expect(modifiedOfficer.stats.hp - stockOfficer.stats.hp).toBe(8);
    standard.store.hurt(stockOfficer, stockOfficer.stats.hp / 2, 0);
    probe.store.hurt(modifiedOfficer, modifiedOfficer.stats.hp / 2, 0);
    expect(standard.powers[0]).toBe(21.5);
    expect(probe.powers[0]).toBe(22);

    const custom = {
      ...defaultBattleConfiguration, version: "test-local-copy",
      limits: { ...defaultBattleConfiguration.limits, playerFormationLimit: 1 },
      decisionIntervals: { targeting: 4 },
    };
    const base = sandboxSetup("contact");
    expect(() => new ArmyBattle({ ...base, configuration: custom })).toThrow("Player formation limit exceeded");
    custom.limits.playerFormationLimit = 4;
    const isolated = new ArmyBattle({ ...base, configuration: custom });
    custom.limits.playerFormationLimit = 5;
    custom.decisionIntervals.targeting = 8;
    expect(isolated.configuration.limits.playerFormationLimit).toBe(4);
    expect(isolated.configuration.decisionIntervals?.targeting).toBe(4);
    expect(Object.isFrozen(isolated.configuration.rules.unitProfiles.infantry)).toBe(true);
    const swamp = new ArmyBattle({ ...base, scene: { terrain: "swamp" } });
    expect(swamp.terrain.sample(480, 550).speed).toBeLessThan(standard.terrain.sample(480, 550).speed);
    const independent = new ScenarioBattle(sandboxScenario("contact")).battle;
    expect(independent.armies[0].formations[0].officer.hp).toBe(stockOfficer.stats.hp);
    expect(independent.powers[0]).toBe(22);
  });
});

function firingPair(withBackup = false) {
  const battle = new ArmyBattle(sandboxSetup("contact"));
  const shooter = battle.armies[0].formations[1].officer;
  const [target, backup] = battle.armies[1].formations[0].soldiers;
  for (const u of battle.store.units) {
    if (u === shooter || u === target || (withBackup && u === backup)) u.stats.speed = 0;
    else battle.store.hurt(u, u.hp, 0);
  }
  Object.assign(shooter, { x: 460, y: 600, cooldown: 0, thinkAt: 0 });
  Object.assign(target, { x: 460, y: 480, hp: 1, cooldown: Infinity });
  Object.assign(backup, { x: 530, y: 420, cooldown: Infinity });
  return { battle, shooter, target };
}

describe("R016 battle event lifecycle", () => {
  it("correlates a single attack, launch, hit, death and settlement and isolates subscribers", () => {
    const { battle, shooter, target } = firingPair();
    const primary = record(battle);
    const disposed = record(battle);
    disposed.unsubscribe();
    const separate = firingPair();
    const other = record(separate.battle);
    before(battle, () => battle.result !== null);
    expect(other.events).toHaveLength(0);
    expect(disposed.events).toHaveLength(0);
    for (const type of ["attackStarted", "projectileLaunched", "attackHit", "damage", "death", "battleSettled"])
      expect(primary.events.filter(e => e.type === type), type).toHaveLength(1);
    const start = primary.events.find(e => e.type === "attackStarted")!;
    const launch = primary.events.find(e => e.type === "projectileLaunched")!;
    const hit = primary.events.find(e => e.type === "attackHit")!;
    const end = primary.events.find(e => e.type === "battleSettled")!;
    if (launch.type !== "projectileLaunched") throw new Error("Missing launch fact");
    expect(start).toMatchObject({ sourceId: shooter.id, targetId: target.id });
    expect(hit).toMatchObject({
      attackId: start.attackId, impactId: launch.impactId, sourceId: shooter.id, targetId: target.id, amount: 1,
    });
    expect(start.tick).toBeLessThan(launch.tick);
    expect(launch.tick).toBeLessThan(hit.tick);
    expect(end).toMatchObject({ winnerArmyId: "blue", tick: hit.tick, reason: "elimination" });
    expect(primary.events.every(e => e.sessionId === battle.sessionId && Object.isFrozen(e))).toBe(true);
    expect(new Set(primary.events.map(e => e.eventId)).size).toBe(primary.events.length);
    expect(primary.events.map(e => e.sequence)).toEqual(primary.events.map(e => e.sequence).sort((a,b) => a-b));
    expect(Reflect.set(end.remainingPower, 0, 999)).toBe(false);
    expect(Reflect.set(hit.position, "x", -5)).toBe(false);
    const count = primary.events.length;
    battle.step();
    battle.step();
    expect(primary.events).toHaveLength(count);
    primary.unsubscribe();
    separate.battle.step();
    expect(other.events.every(e => e.sessionId === separate.battle.sessionId)).toBe(true);
    expect(other.events.length).toBeGreaterThan(0);
    expect(primary.events).toHaveLength(count);
  });

  it.each(["windup", "flight"] as const)("reports one %s cancellation without damaging a dead target", stage => {
    const { battle, shooter, target } = firingPair(true);
    const { events } = record(battle);
    before(battle, () => events.some(e => e.type === (stage === "windup" ? "attackStarted" : "projectileLaunched")));
    const start = events.find(e => e.type === "attackStarted")!;
    shooter.cooldown = Infinity;
    battle.store.hurt(target, target.hp, battle.time);
    before(battle, () => events.some(e => e.type === "attackCancelled"));
    for (let i = 0; i < 5; i++) battle.step();
    const canceled = events.filter(e => e.type === "attackCancelled" && e.attackId === start.attackId);
    expect(canceled).toHaveLength(1);
    expect(canceled[0].targetId).toBe(target.id);
    expect(events.some(e => e.type === "attackHit" && e.attackId === start.attackId)).toBe(false);
  });

  it("preserves all logic facts under a zero visual budget", () => {
    const base = sandboxSetup("contact");
    const vanilla = new ArmyBattle(base);
    const configuration = vanilla.configuration;
    const rules = configuration.rules;
    const silent = new ArmyBattle({ ...base, configuration: {
      ...configuration, version: "test-zero-visual-budget",
      rules: { ...rules, balance: { ...rules.balance, maxEffects: 0 } },
    } });
    const first = record(vanilla), second = record(silent);
    while (!vanilla.result && vanilla.tick < 650) {
      vanilla.step();
      silent.step();
      expect(silent.view.combat.events).toHaveLength(0);
    }
    const facts = (events: GameplayEvent[]) => events.map(({ eventId: _id, sessionId: _sid, ...fact }) => fact);
    expect(first.events.some(e => e.type === "attackHit")).toBe(true);
    expect(facts(second.events)).toEqual(facts(first.events));
    expect(silent.result).toEqual(vanilla.result);
    expect(silent.store.units).toEqual(vanilla.store.units);
  });
});

describe("R012 reproducible seed", () => {
  it("pins the RNG algorithm and reproduces every tick including same-tick skill ordering", () => {
    const rng = new SeededRng(42);
    expect(rngAlgorithmVersion).toBe("mulberry32-v1");
    expect(Array.from({ length: 5 }, () => rng.nextUint32()))
      .toEqual([2581720956, 1925393290, 3661312704, 2876485805, 750819978]);
    expect(() => new SeededRng(-1)).toThrow("unsigned 32-bit");
    const scene = sandboxScenario("seedProbe");
    function run(seed: number) {
      const trace: string[] = [], tags: [number, number | null][] = [], damage: unknown[] = [];
      const summary = runHeadless({ ...scene, seed }, {
        onTick: b => trace.push(snapshot(b)),
        onEvent: e => {
          if (e.type === "armySkillHit") tags.push([e.tick, e.targetId]);
          if (e.type === "damage") damage.push([e.tick, e.sourceId, e.targetId, e.amount]);
        },
      });
      return { trace, tags, damage, summary };
    }
    const original = run(scene.seed);
    const other = run(scene.seed + 1);
    expect(run(scene.seed)).toEqual(original);
    expect(original.tags.map(([tick]) => tick)).toEqual([0, 7, 7, 18, 30]);
    expect(original.summary.events.armySkillCast).toBe(5);
    expect(original.summary.events.armySkillHit).toBe(5);
    expect(original.summary.commands).toEqual({ processed: 5, rejected: 0, pending: 0 });
    expect(other.tags).not.toEqual(original.tags);
    expect(other.damage).toEqual(original.damage);
    expect(other.summary.outcome).toEqual(original.summary.outcome);
    console.info("R012 probe targets:", { sameSeed: original.tags, differentSeed: other.tags });
  });
});

describe("R017 sandbox scene input", () => {
  it("builds distinct configurable armies and rejects invalid inputs before a battle is used", () => {
    const scene = sandboxScenario("contact");
    const [blue, red] = scene.armies;
    const different = {
      ...scene, seed: 5, scene: { terrain: "bridge" as const },
      armies: [{
        ...blue, progress: { ...blue.progress, formations: blue.progress.formations.map(
          f => ({ ...f, kind: "spearman" as const, tier: "advanced" as const, soldierCount: 12, level: 6 }),
        ) },
        positions: { ...blue.positions, line: { x: 495, y: 655 } },
      }, red] as const,
    };
    const session = new ScenarioBattle(different);
    expect(session.battle.terrain.kind).toBe("bridge");
    expect(session.battle.seed).toBe(5);
    expect(session.battle.armies[0].formations[0].progress).toMatchObject({ kind: "spearman", tier: "advanced", level: 6 });
    expect(session.battle.squads[0]).toMatchObject({ x: 495, y: 655 });
    const officer = session.battle.armies[0].formations[0].officer;
    expect(officer.y).toBe(655);
    expect(Math.abs(officer.x - 495)).toBeLessThan(officer.stats.radius + 1);
    expect(session.battle.store.alive).toEqual([26, 22]);
    expect(session.dispatch({ type: "officerDown", armyId: "blue", formationId: "line" })).toBe(true);
    expect(session.battle.store.alive).toEqual([25, 22]);
    const reset = new ScenarioBattle(different);
    expect(reset.battle.sessionId).not.toBe(session.battle.sessionId);
    expect(reset.battle.store.alive).toEqual([26, 22]);
    expect(() => parseBattleScenario({ ...scene, seed: 1.5 })).toThrow("Invalid seed");
    expect(() => parseBattleScenario({ ...scene, rulesVersion: "unknown" })).toThrow("Unsupported rules version");
    expect(() => parseBattleScenario({ ...scene, configurationVersion: "unknown" })).toThrow("Unsupported configuration version");
    expect(() => parseBattleScenario({ ...scene, scene: { terrain: "unknown" } })).toThrow("Unknown terrain");
    expect(() => new ScenarioBattle({ ...scene, armies: [blue, blue] })).toThrow("nonempty and distinct");
    expect(() => new ScenarioBattle({ ...scene, armies: [{ ...blue, positions: {} }, red] })).toThrow("Positions must match");
    expect(() => new ScenarioBattle({ ...scene, armies: [{ ...blue, positions: { ...blue.positions, line: { x: -1, y: 5 } } }, red] }))
      .toThrow("Blocked formation deployment");
    expect(() => parseBattleScenario({ ...scene, commands: [
      { tick: 1, type: "skill", armyId: "blue", skillId: "missing" },
    ] })).toThrow("Unknown skill");
  });
});

describe("R018 headless scenario summary", () => {
  it("returns a real time-limit settlement, but never adjudicates a partial run", () => {
    const scene = sandboxScenario("timeLimit");
    const partial = runHeadless(scene, { maxTicks: 2399 });
    expect(partial).toMatchObject({
      status: "incomplete", tick: 2399, outcome: null, winnerArmyId: null, reason: null,
      remainingPower: [22, 11], events: {},
    });
    expect(partial.events.battleSettled).toBeUndefined();
    expect(runHeadless(scene)).toMatchObject({
      status: "settled", tick: 2400, seconds: 120, winnerArmyId: "blue", reason: "timeLimit",
      remainingPower: [22, 11], events: { battleSettled: 1 },
      armies: [{ id: "blue", alive: 22, dead: 0 }, { id: "red", alive: 11, dead: 0 }],
    });
    expect(() => runHeadless(scene, { maxTicks: -1 })).toThrow("Invalid maxTicks");
  });
});
