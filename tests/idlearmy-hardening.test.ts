import { describe, expect, it } from "vitest";
import { FixedStepClock } from "../src/battle-core/clock";
import type { BattleEventCursor } from "../src/battle-core/event-window";
import type { GameplayEvent } from "../src/battle-core/events";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { describeBattle } from "../src/idlearmy/battle/diagnostics";
import { runHeadless } from "../src/idlearmy/battle/headless";
import { canonicalBattleData } from "../src/idlearmy/battle/reproduction";
import { foundationBattleConfiguration, idleArmyRuntime, snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { sandboxScenario, sandboxSetup } from "../src/idlearmy/data/sandbox";
import { snapshot } from "./fixtures/idlearmy-contact";

describe("V4.0.1 configuration safety", () => {
  it.each([
    ["capacity", { capacity: 8001 }],
    ["hz", { hz: 60 }],
    ["collisionIterations", { collisionIterations: 0.5 }],
    ["softCollision", { softCollision: Infinity }],
    ["projectileSpeed", { projectileSpeed: 0 }],
    ["slotResume", { slotResume: 0 }],
  ] as const)("rejects invalid numeric constraint %s before battle creation", (key, patch) => {
    const { rules } = foundationBattleConfiguration;
    expect(() => new ArmyBattle({
      ...sandboxSetup("contact"),
      configuration: { ...foundationBattleConfiguration, rules: { ...rules, balance: { ...rules.balance, ...patch } } },
    })).toThrow(key === "hz" ? /tick rate/ : new RegExp(key));
  });

  it("accepts intentional zeros, distinguishes same-label settings and does not share mutable source data", () => {
    const { rules, ...rest } = foundationBattleConfiguration;
    const input = { ...rules.unitProfiles.archer, speed: 0, range: 0, damage: 0, windup: 0 };
    const built = snapshotBattleConfiguration({
      ...rest, rules: { ...rules, unitProfiles: { ...rules.unitProfiles, archer: input } },
    });
    expect(canonicalBattleData(built)).not.toEqual(canonicalBattleData(foundationBattleConfiguration));
    input.speed = 50;
    expect(built.rules.unitProfiles.archer.speed).toBe(0);
    expect(Object.isFrozen(built.rules.unitProfiles.archer)).toBe(true);
    expect(built.limits).toMatchObject({ initialSoldiers: 10, playerFormationLimit: 40, battleSeconds: 120 });
  });

  it("checks geometry, IDs, policy outputs, and contradicting parameters", () => {
    const setup = sandboxSetup("contact");
    const config = foundationBattleConfiguration;
    const { rules } = config;
    expect(() => new ArmyBattle({ ...setup, scene: { ...setup.scene, world: { ...rules.maps.legacy, width: NaN } } }))
      .toThrow("world.width");
    expect(() => new ArmyBattle({ ...setup, decisionIntervals: { targeting: 0 } }))
      .toThrow("Invalid decision interval");
    expect(() => new ArmyBattle({ ...setup, policies: { ...setup.policies, remainingUnitPower: () => Infinity } }))
      .toThrow("Invalid remaining unit power");
    expect(() => new ArmyBattle({ ...setup, policies: { ...setup.policies, remainingUnitPower: () => Number.MAX_VALUE } }))
      .toThrow("Invalid total remaining power");
    expect(() => snapshotBattleConfiguration({ ...config, skills: { " ": { label: "Invalid" } } }))
      .toThrow("skill ID");
    expect(() => snapshotBattleConfiguration({
      ...config, rules: { ...rules, ai: { ...rules.ai, formationPaceQuantile: 1 } },
    })).toThrow("formationPaceQuantile");
    expect(() => snapshotBattleConfiguration({
      ...config, rules: { ...rules, charge: { ...rules.charge, displacementStep: 0 } },
    })).toThrow("displacementStep");
  });
});

describe("V4.0.1 event boundaries", () => {
  it("delivers the same facts across multi-tick frames, paused redraws and speed changes", () => {
    const session = new ScenarioBattle(sandboxScenario("seedProbe"));
    const { battle } = session;
    const view = battle.view;
    const authority: GameplayEvent[] = [];
    const consumed: GameplayEvent[] = [];
    battle.events.subscribe(e => authority.push(e));
    const clock = new FixedStepClock(battle.hz);
    let cursor: BattleEventCursor | undefined;
    for (const speed of [1, 2, 4] as const) {
      clock.speed = speed;
      for (const frame of [0.05, 0.3, 0.15, 0.08, 0.5]) {
        clock.advance(frame, () => session.advance());
        const page = view.readEvents!(cursor);
        expect(page.dropped).toBe(0);
        expect(page.pending).toBe(0);
        consumed.push(...page.events);
        cursor = page.cursor;
        for (let i = 0; i < 3; i++) expect(view.readEvents!(cursor).events).toEqual([]);
      }
    }
    expect(new Set(consumed.map(e => e.tick)).size).toBeGreaterThan(2);
    expect(consumed).toEqual(authority);
    expect(clock.diagnostics.droppedSimulationSeconds).toBeGreaterThan(0);
    const reset = new ScenarioBattle(sandboxScenario("contact"));
    expect(reset.battle.view.readEvents!(cursor)).toMatchObject({ sessionChanged: true, events: [], pending: 0 });
  });

  it("reports bounded history overflow exactly and leaves the authoritative subscriber complete", () => {
    const { BattleEvents } = idleArmyRuntime.kernel.events;
    const journal = new BattleEvents("test", true);
    let recorded = 0;
    journal.subscribe(() => recorded++);
    const point = { x: 2, y: 3 };
    for (let i = 0; i < 4110; i++) {
      if (i % 8 === 0) journal.beginTick();
      journal.publish({ type: "knockback", amount: 0 }, i / 20, 1, 2, point);
      if (i % 20 === 0) journal.present("hit", 1, i / 20, 1, 2, point);
    }
    const first = journal.read(undefined, 32);
    expect(recorded).toBe(4110);
    expect(first).toMatchObject({ cursor: { sessionId: "test", sequence: 46 }, dropped: 14, pending: 4064 });
    expect(first.events[0].eventId).toBe("test:logic:15");
    expect(Object.isFrozen(first.events)).toBe(true);
    expect(Reflect.set(first.events[0].position, "x", 9)).toBe(false);
    expect(journal.read(first.cursor, 4096).events.at(-1)?.sequence).toBe(4110);
    expect(journal.presentation.every(e => e.eventId.startsWith("test:fx:"))).toBe(true);
  });

  it("isolates subscriber errors, payload writes, reentry and store mutations without losing authoritative facts", () => {
    const scenario = sandboxScenario("seedProbe");
    const control = new ScenarioBattle(scenario), subject = new ScenarioBattle(scenario);
    const { battle } = subject;
    const received: GameplayEvent[] = [];
    const receive = (e: GameplayEvent) => received.push(e);
    const stop = battle.events.subscribe(receive);
    battle.events.subscribe(receive);
    battle.events.subscribe(() => battle.step());
    battle.events.subscribe(() => battle.store.hurt(battle.store.units[0], 1, 0));
    battle.events.subscribe(event => {
      if (!Reflect.set(event.position, "x", -1)) throw new Error("read-only event");
    });
    for (let i = 0; i < 50; i++) {
      control.advance();
      subject.advance();
      expect(snapshot(battle), `tick ${i}`).toBe(snapshot(control.battle));
    }
    expect(received).toHaveLength(battle.view.readEvents!().events.length);
    expect(battle.events.diagnostics).toMatchObject({ failures: received.length * 3, lastFailure: "read-only event" });
    stop();
    const count = received.length;
    subject.advance();
    expect(received).toHaveLength(count);
    expect(() => battle.step(false, { begin: () => { throw new Error("core observer failure"); }, end() {} }))
      .toThrow("core observer failure");
    expect(() => battle.step()).toThrow("failed battle");
  });

  it("cancels real in-flight attacks before the only terminal event and never changes HP afterwards", () => {
    const { battle } = new ScenarioBattle(sandboxScenario("contact"));
    const facts: GameplayEvent[] = [];
    battle.events.subscribe(e => facts.push(e));
    for (let i = 0; i < 150 && !battle.view.combat.impacts.length; i++) battle.step();
    expect(battle.view.combat.impacts.length).toBeGreaterThan(0);
    const pending = battle.view.combat.impacts.find(i => i.dueTick > battle.tick + 1)!;
    expect(pending).toBeDefined();
    const impactId = pending.id, attackId = pending.attackId;
    expect(facts.find(e => e.type === "projectileLaunched" && e.impactId === impactId))
      .toMatchObject({ attackId });
    for (const u of battle.store.units) if (u.team === 1) battle.store.hurt(u, u.hp, battle.time);
    battle.step();
    expect(battle.view.combat.impacts).toEqual([]);
    expect(facts.filter(e => e.type === "impactCancelled" && e.impactId === impactId))
      .toEqual([expect.objectContaining({ attackId, reason: "battleSettled" })]);
    expect(facts.at(-1)?.type).toBe("battleSettled");
    const frozen = snapshot(battle), count = facts.length;
    battle.step();
    battle.combat.tick(battle.time + 1);
    expect(() => battle.store.hurt(battle.armies[0].formations[0].officer, 1, battle.time)).toThrow("closed battle");
    expect(facts).toHaveLength(count);
    expect(snapshot(battle)).toBe(frozen);
  });
});

describe("V4.0.1 replay and resource ownership", () => {
  it("replays the actual accepted and rejected manual attempts in same-tick order", () => {
    const scenario = sandboxScenario("seedProbe");
    const session = new ScenarioBattle(scenario);
    for (let i = 0; i < 7; i++) session.advance();
    const order = { type: "officerDown", armyId: "blue", formationId: "line" } as const;
    expect(session.dispatch(order)).toBe(true);
    expect(session.dispatch(order)).toBe(false);
    session.advance();
    const record = session.replayRecord();
    expect(record.attempts.filter(a => a.command.tick === 7).map(a => [a.source, a.accepted])).toEqual([
      ["manual", true], ["manual", false], ["scheduled", true], ["scheduled", true],
    ]);
    const loaded = new ScenarioBattle(record.input);
    for (let i = 0; i < record.observedTick; i++) loaded.advance();
    expect(snapshot(loaded.battle)).toBe(snapshot(session.battle));
    expect(runHeadless(record.input, { maxTicks: record.observedTick }).events).toEqual(session.summary().events);
    expect(loaded.summary().commands.rejected).toBe(session.summary().commands.rejected);
    expect(record.pendingCommands).toHaveLength(2);
    const corrupted = { ...record.input, commands: record.input.commands.map(c => ({ ...c, expectedAccepted: true })) };
    expect(() => runHeadless(corrupted, { maxTicks: record.observedTick })).toThrow("acceptance mismatch");
    const inspected = describeBattle(session.battle);
    inspected.units[0].x = -1;
    expect(session.battle.store.units[0].x).not.toBe(-1);
    session.dispose();
    session.dispose();
    expect(session.advance()).toBe(false);
    expect(session.dispatch(order)).toBe(false);
    expect(session.battle.tick).toBe(8);
    expect(new ScenarioBattle(scenario).battle.store.units[0].hp).toBeGreaterThan(0);
  });

  it("reproduces a manual mutation at the captured final tick without inventing another tick", () => {
    const session = new ScenarioBattle(sandboxScenario("contact"));
    session.advance();
    session.dispatch({ type: "officerDown", armyId: "blue", formationId: "line" });
    const record = session.replayRecord();
    expect(runHeadless(record.input, {
      maxTicks: record.observedTick, applyCommandsAtFinalTick: true,
    })).toEqual(record.summary);
  });
});
