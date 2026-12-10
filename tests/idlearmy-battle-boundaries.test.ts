import { afterEach, describe, expect, it, vi } from "vitest";
import { FixedStepClock } from "../src/battle-core/clock";
import type { BattleView } from "../src/battle-core/domain";
import { BattleRenderer } from "../src/expedition/rendering/renderer";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { prototypeWorld } from "../src/idlearmy/data/prototype-terrain";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { simulatedCanvas } from "./fixtures/simulated-canvas";

const hz = 20;
const stepSeconds = 0.05;
const maxTicks = 650;

function contactSetup() {
  const setup = sandboxSetup("contact");
  return { ...setup, scene: { ...setup.scene, world: { ...prototypeWorld } } };
}

function freezeDeep<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const key of Reflect.ownKeys(value)) freezeDeep(Reflect.get(value, key));
    Object.freeze(value);
  }
  return value;
}

function snapshot(battle: ArmyBattle): string {
  // Exclude only session identity; event order and payloads stay in the comparison.
  return JSON.stringify({
    tick: battle.tick,
    time: battle.time,
    units: battle.store.units,
    squads: battle.squads,
    commands: battle.regimentalFormation.commands,
    impacts: battle.combat.impacts,
    gameplay: battle.events.gameplay,
    presentation: battle.events.presentation,
    alive: battle.store.alive,
    dead: battle.store.dead,
    statistics: battle.statistics,
    powers: battle.powers,
    result: battle.result,
  }, (key, value: unknown) =>
    key === "sessionId" || key === "eventId" ? undefined :
      value instanceof Map || value instanceof Set ? [...value] : value);
}

function compareSnapshot(actual: string, expected: string, label: string): void {
  // Preserve diagnostic details without diffing every matching tick.
  if (actual !== expected) expect(JSON.parse(actual), label).toEqual(JSON.parse(expected));
}

function recordContact(battle: ArmyBattle, onTick?: (view: BattleView) => void) {
  const ticks = [snapshot(battle)];
  const activity = { commands: 0, arrows: 0, damage: 0, death: 0 };
  while (!battle.result && battle.tick < maxTicks) {
    battle.step();
    onTick?.(battle.view);
    ticks.push(snapshot(battle));
    if ([...battle.regimentalFormation.commands.values()].some((c) => c.targetSquad !== undefined))
      activity.commands++;
    if (battle.combat.impacts.some((i) => i.kind === "arrow")) activity.arrows++;
    for (const event of battle.events.gameplay) {
      if (event.type === "damage") activity.damage++;
      if (event.type === "death") activity.death++;
    }
  }
  expect(battle.result).toMatchObject({ reason: "elimination" });
  for (const count of Object.values(activity)) expect(count).toBeGreaterThan(0);
  return { ticks, activity };
}

function rejectWrites(object: object, key: PropertyKey, value: unknown) {
  const original = Reflect.get(object, key);
  expect(Object.isFrozen(object)).toBe(true);
  expect(Reflect.set(object, key, value)).toBe(false);
  expect(Reflect.defineProperty(object, key, { value })).toBe(false);
  // Deleting an inherited getter reports success but does not remove the field.
  expect(Reflect.deleteProperty(object, key)).toBe(!Object.hasOwn(object, key));
  expect(Reflect.get(object, key)).toStrictEqual(original);
}

afterEach(() => vi.unstubAllGlobals());

describe("R007 simulation and rendering boundaries", () => {
  it("matches headless, view readers and the real Canvas renderer at every combat tick and LOD", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
    expect(typeof OffscreenCanvas).toBe("undefined");
    const input = contactSetup();
    const headless = new ArmyBattle(input);
    const reference = recordContact(headless);
    const reading = new ArmyBattle(input);
    const readTrace = recordContact(reading, (view) => {
      expect(view.tick).toBe(reading.tick);
      expect(view.store.units.filter((u) => u.hp > 0).length).toBe(view.store.alive[0] + view.store.alive[1]);
      expect(view.combat.impacts.map((i) => [i.id, i.x, i.y])).toEqual(
        reading.combat.impacts.map((i) => [i.id, i.x, i.y]),
      );
      expect(view.events).toEqual(reading.events.gameplay);
      expect(view.combat.events).toEqual(reading.events.presentation);
    });

    const context = new Proxy({}, {
      get: (target, key) => Reflect.get(target, key) ?? (() => undefined),
    });
    const canvas = () => simulatedCanvas(context);
    vi.stubGlobal("document", { createElement: canvas });
    const renderer = new BattleRenderer(canvas() as unknown as HTMLCanvasElement);
    const rendered = new ArmyBattle(input);
    const seenLods = new Set<number>();
    const renderTrace = recordContact(rendered, (view) => {
      const lod = ([0, 1, 2, 3, 4] as const)[view.tick % 5];
      renderer.render(view, false, lod, { elapsed: stepSeconds });
      seenLods.add(renderer.audit.lod);
      expect(renderer.audit.drawnSoldiers).toBe(view.store.alive[0] + view.store.alive[1]);
    });
    expect(seenLods.size).toBe(5);
    for (const [label, trace] of [["view", readTrace], ["canvas", renderTrace]] as const) {
      expect(trace.ticks.length).toBe(reference.ticks.length);
      trace.ticks.forEach((state, tick) => compareSnapshot(state, reference.ticks[tick], `${label} tick ${tick}`));
    }
    console.info("R007 contact:", { ticks: headless.tick, ...reference.activity, dead: headless.store.dead, result: headless.result });
  });

  it("rejects render-side writes to nested unit, world, projectile and event data", () => {
    const battle = new ArmyBattle(contactSetup());
    const { view } = battle;
    const [unit] = view.store.units;
    rejectWrites(view, "tick", -1);
    rejectWrites(view.setup, "terrain", "swamp");
    rejectWrites(view.setup.world!, "width", 0);
    rejectWrites(view.store, "units", []);
    rejectWrites(view.store.units, 0, {});
    rejectWrites(view.store.alive, 0, 0);
    rejectWrites(unit, "hp", 0);
    rejectWrites(unit, "x", 0);
    rejectWrites(unit, "state", "dead");
    rejectWrites(unit.stats, "damage", 0);
    rejectWrites(view.combat, "impacts", []);
    let projectileChecked = false, eventChecked = false, visualChecked = false;
    recordContact(battle, () => {
      const impact = view.combat.impacts.find((i) => i.kind === "arrow");
      const event = view.events.find((e) => e.type === "damage" && e.observation !== null);
      const visual = view.combat.events[0];
      if (impact && !projectileChecked) {
        rejectWrites(view.combat.impacts, "length", 0);
        rejectWrites(impact, "target", -1);
        rejectWrites(impact, "damage", 0);
        expect(impact.projectilePath).toBeUndefined();
        projectileChecked = true;
      }
      if (event?.type === "damage" && event.observation && !eventChecked) {
        rejectWrites(view.events, "length", 0);
        rejectWrites(event, "amount", 0);
        rejectWrites(event.position, "y", 0);
        rejectWrites(event.observation, "damage", 0);
        rejectWrites(event.observation.source, "x", 0);
        rejectWrites(event.observation.target, "heading", 0);
        eventChecked = true;
      }
      if (visual && !visualChecked) {
        rejectWrites(view.combat.events, "length", 0);
        rejectWrites(visual, "amount", 0);
        rejectWrites(visual.position, "x", 0);
        visualChecked = true;
      }
    });
    expect([projectileChecked, eventChecked, visualChecked]).toEqual([true, true, true]);
    expect(view.store.units[0]).toBe(unit);
    expect(unit.hp).toBe(battle.store.require(unit.id).hp);
  });
});

describe("R008 permanent progress isolation", () => {
  it("keeps both frozen armies intact through actual deaths and creates a fresh deployment", () => {
    const input = freezeDeep(contactSetup());
    const progress = () => input.armies.map((a) => a.progress);
    const before = JSON.stringify(progress());
    const oldBattle = new ArmyBattle(input);
    const initial = snapshot(oldBattle);
    const oldCooldowns = oldBattle.store.units.map((u) => u.cooldown);
    recordContact(oldBattle);
    for (const n of oldBattle.store.dead) expect(n).toBeGreaterThan(0);
    for (const role of ["officer", "soldier"]) {
      const fallen = oldBattle.store.units.find((u) => u.role === role && u.hp === 0);
      expect(fallen, role).toBeDefined();
    }
    expect(JSON.stringify(progress())).toBe(before);
    // Explicit stale control in the ended battle; contact itself need not trigger a control ability.
    const survivor = oldBattle.store.units.find((u) => u.hp > 0)!;
    survivor.control = { untilTick: oldBattle.tick + 10, immuneUntilTick: oldBattle.tick + 20 };
    survivor.target = 42;
    survivor.cooldown = 8;
    const ended = snapshot(oldBattle);

    const next = new ArmyBattle(input);
    expect(next.sessionId).not.toBe(oldBattle.sessionId);
    compareSnapshot(snapshot(next), initial, "redeployed tick 0");
    expect(next.events.gameplay).toHaveLength(0);
    expect(next.events.presentation).toHaveLength(0);
    expect(next.combat.impacts).toHaveLength(0);
    for (const army of next.armies) {
      expect(army).not.toBe(oldBattle.armies[army.side]);
      army.formations.forEach((formation, i) => {
        const declared = input.armies[army.side].progress.formations[i];
        expect(formation.progress).toEqual(declared);
        expect(formation.progress).not.toBe(declared);
        expect(formation).not.toBe(oldBattle.armies[army.side].formations[i]);
        expect(formation.soldiers).toHaveLength(declared.soldierCount);
        expect(formation.officer.hp).toBe(formation.officer.stats.hp);
      });
    }
    for (const u of next.store.units) {
      const prior = oldBattle.store.require(u.id);
      expect(u).not.toBe(prior);
      expect(u.stats).not.toBe(prior.stats);
      expect(u.hp).toBe(u.stats.hp);
      expect(u.target).toBe(-1);
      expect(u.attackTarget).toBe(-1);
      expect(u.cooldown).toBe(oldCooldowns[u.id]);
      expect(u.control).toBeUndefined();
    }
    next.step();
    const freshUnit = next.store.units[0];
    next.store.hurt(freshUnit, freshUnit.hp, next.time);
    compareSnapshot(snapshot(oldBattle), ended, "new battle changes cannot reach the old battle");
    expect(JSON.stringify(progress())).toBe(before);
    console.info("R008 redeployment:", { oldDead: oldBattle.store.dead, nextDeployed: next.store.units.length });
  });
});

describe("R009 fixed simulation ticks", () => {
  it("matches direct steps at 30, 60, 120 FPS and irregular frame slices through settlement", () => {
    const input = contactSetup();
    const direct = new ArmyBattle(input);
    expect(direct.hz).toBe(hz);
    const reference = recordContact(direct);
    const patterns = [
      ["30 FPS", [1 / 30]],
      ["60 FPS", [1 / 60]],
      ["120 FPS", [1 / 120]],
      ["irregular", [0.007, 0.098, 0.016, 0.012, 0.221, 0.034]],
    ] as const;
    for (const [label, slices] of patterns) {
      const battle = new ArmyBattle(input);
      const clock = new FixedStepClock(battle.hz);
      const step = () => {
        battle.step();
        expect(battle.time).toBeCloseTo(battle.tick * stepSeconds, 9);
        compareSnapshot(snapshot(battle), reference.ticks[battle.tick], `${label} tick ${battle.tick}`);
        if (battle.result) return false;
      };
      let frames = 0, wallSeconds = 0;
      while (frames < maxTicks * 8 && !battle.result) {
        const elapsed = slices[frames++ % slices.length];
        wallSeconds += elapsed;
        clock.advance(elapsed, step);
      }
      expect(battle.tick).toBe(direct.tick);
      expect(battle.result).toEqual(direct.result);
      expect(clock.advance(0, step)).toBe(0);
      battle.step();
      compareSnapshot(snapshot(battle), reference.ticks[direct.tick], `${label} after settlement`);
      console.info("R009 slices:", { label, frames, wallSeconds: Number(wallSeconds.toFixed(3)), ticks: battle.tick, simulatedSeconds: battle.result?.seconds });
    }
  });

  it("bounds elapsed input, accumulated debt and per-frame catch-up without altering dt", () => {
    const clock = new FixedStepClock(hz);
    expect(clock.advance(-1, () => {})).toBe(0);
    expect(clock.advance(50, () => {})).toBe(5); // clamp the wall-time input to 0.25 seconds
    expect(clock.advance(0, () => {})).toBe(0);
    clock.speed = 4;
    expect(clock.advance(50, () => {})).toBe(8); // 0.50 seconds debt max, 8 ticks used
    expect(clock.advance(50, () => {})).toBe(8); // new input cannot grow debt beyond 0.50
    expect(clock.advance(0, () => {})).toBe(2); // only 0.10 seconds left
    expect(clock.advance(0, () => {})).toBe(0);
    const stop = vi.fn(() => false);
    expect(clock.advance(0.25, stop)).toBe(1);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(clock.advance(0, stop)).toBe(0);
  });
});
