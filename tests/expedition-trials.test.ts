import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { BattleRenderer } from "../src/expedition/rendering/renderer";
import { battleTrials } from "../src/expedition/data/battle-trials";
import { TrialSession } from "../src/expedition/trials/session";
import { parseTrialOptions, trialSetup } from "../src/expedition/trials/setup";
import type { DamageObservation } from "../src/expedition/battle/observation";
import { readTrialAction } from "../src/expedition/ui/trials-view";
import { TrialTelemetry } from "../src/expedition/trials/telemetry";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const session = (id: "A" | "B" | "C" = "B") =>
  new TrialSession({ trialId: id, hero: "warrior", seed: 1 });
const finish = (trial: TrialSession, skillTicks: readonly number[] = []) => {
  while (!trial.engine!.result && trial.tick < 3601) {
    if (skillTicks.includes(trial.tick)) trial.dispatch({ type: "skill" });
    trial.step();
  }
  expect(trial.engine!.result).not.toBeNull();
};

describe("Step 1 isolated battle trials", () => {
  it("measures only physically accessible gaps and separates censored samples", () => {
    // Measurement unit fixture only. The browser baselines never reposition units.
    const metrics = new TrialTelemetry();
    const battle = new BattleEngine({
      ...trialSetup("A", "warrior", 1),
      roster: [
        { id: 0, kind: "infantry", wounded: false },
        { id: 1, kind: "infantry", wounded: false },
      ],
      enemies: [{ kind: "infantry", count: 1 }],
    });
    const [victim, replacement, enemy] = battle.store.units;
    victim.x = replacement.x = enemy.x = 480;
    victim.y = 500;
    replacement.y = 540;
    enemy.y = 492;
    metrics.attach(battle);
    battle.store.hurt(victim, victim.hp, 0.05);
    metrics.observeDamage({
      source: { ...enemy, kind: "infantry" },
      target: { ...victim, kind: "infantry" },
      at: 0.05,
      damage: victim.stats.hp,
      killed: true,
      charge: false,
    });
    battle.time = 0.05;
    metrics.sample();
    expect(metrics.snapshot().gaps.opened).toBe(0);
    expect(metrics.snapshot().gaps.medianSeconds).toBeNull();
    enemy.x = 520;
    battle.time = 0.1;
    metrics.sample();
    expect(metrics.snapshot().gaps.opened).toBe(1);
    replacement.y = 510;
    battle.time = 0.5;
    metrics.sample();
    expect(metrics.snapshot().gaps.filled).toBe(1);
    expect(metrics.snapshot().gaps.medianSeconds).toBeCloseTo(0.4);
    const unfinished = new TrialTelemetry();
    replacement.y = 540;
    unfinished.attach(battle);
    unfinished.observeDamage({
      source: { ...enemy, kind: "infantry" },
      target: { ...victim, kind: "infantry" },
      at: 1,
      damage: victim.stats.hp,
      killed: true,
      charge: false,
    });
    battle.time = 1;
    unfinished.sample();
    battle.time = 5.1;
    unfinished.sample();
    expect(unfinished.snapshot().gaps.censored).toBe(1);
    expect(unfinished.snapshot().gaps.medianSeconds).toBeNull();
  });
  it.each(battleTrials)(
    "deploys $id with exact counts and unique IDs, hero separate",
    (fixture) => {
      const battle = new BattleEngine(trialSetup(fixture.id, "warrior", 1));
      expect(battle.store.alive).toEqual([
        fixture.friendly.reduce((n, u) => n + u.count, 0),
        fixture.enemies.reduce((n, u) => n + u.count, 0),
      ]);
      expect(new Set(battle.store.units.map((u) => u.id)).size).toBe(
        battle.store.units.length,
      );
      expect(battle.store.units.filter((u) => u.hero)).toHaveLength(1);
      expect(new Set(battle.setup.roster.map((u) => u.id)).size).toBe(
        battle.setup.roster.length,
      );
    },
  );
  it.each(["A", "B", "C"] as const)(
    "replays %s with identical real events and actions at the same tick",
    (id) => {
      const a = session(id),
        b = session(id);
      finish(a, [80, 160, 300, 550]);
      finish(b, [80, 160, 300, 550]);
      expect(a.snapshot()).toEqual(b.snapshot());
      expect(a.engine!.store.units.map((u) => [u.id, u.hp, u.x, u.y])).toEqual(
        b.engine!.store.units.map((u) => [u.id, u.hp, u.x, u.y]),
      );
      const first = a.snapshot();
      a.dispatch({ type: "replay" });
      expect(a.tick).toBe(0);
      expect(a.telemetry!.snapshot().hitCount).toBe(0);
      finish(a, [80, 160, 300, 550]);
      expect(a.snapshot()).toEqual(first);
    },
  );
  it("diagnostics do not alter an unobserved engine's battle outcome", () => {
    const observed = session(),
      plain = new BattleEngine(trialSetup("B", "warrior", 1));
    finish(observed);
    while (!plain.result) plain.step();
    expect(observed.engine!.result).toEqual(plain.result);
    expect(observed.engine!.store.units).toEqual(plain.store.units);
    const metrics = observed.telemetry!.snapshot();
    expect(
      metrics.kinds
        .filter((r) => r.team === 0)
        .reduce((sum, r) => sum + r.kills, 0),
    ).toBe(plain.result!.kills);
    for (const team of [0, 1]) {
      const actualHpLoss = plain.store.units
        .filter((u) => u.team === team)
        .reduce((sum, u) => sum + u.stats.hp - u.hp, 0);
      expect(
        metrics.kinds
          .filter((r) => r.team === team)
          .reduce((sum, r) => sum + r.taken, 0),
      ).toBeCloseTo(actualHpLoss, 6);
    }
    expect(metrics.enemyArchers.moved).toBeGreaterThan(0);
    expect(metrics.enemyArchers.attackWindup).toBeGreaterThan(0);
  });
  it("records capped HP damage and deaths once, not overkill or visual event retention", () => {
    const events: DamageObservation[] = [];
    const engine = new BattleEngine(trialSetup("A", "warrior", 1), (event) =>
      events.push(event),
    );
    const attacker = engine.store.units[0],
      victim = engine.store.units.find((u) => u.team === 1)!;
    // Unit instrumentation test only, never used as a playable baseline fixture.
    victim.hp = 1;
    attacker.x = victim.x;
    attacker.y = victim.y + 10;
    attacker.attackTarget = victim.id;
    attacker.attackAt = 0;
    engine.index.rebuild(engine.store.units);
    engine.combat.tick(0);
    const hit = events.filter(
      (e) => e.source.id === attacker.id && e.target.id === victim.id,
    );
    expect(hit).toHaveLength(1);
    expect(hit[0].damage).toBe(1);
    expect(hit[0].killed).toBe(true);
    engine.combat.tick(10);
    expect(engine.combat.events).toHaveLength(0);
    expect(events.filter((e) => e.target.id === victim.id)).toHaveLength(1);
  });
  it("counts only cavalry which actually removed HP from an enemy archer", () => {
    const trial = session();
    const expected = new Set<number>();
    const observe = trial.telemetry!.observeDamage;
    const engine = new BattleEngine(trialSetup("B", "warrior", 1), (event) => {
      observe(event);
      if (
        event.source.team === 0 &&
        event.source.kind === "cavalry" &&
        event.target.kind === "archer" &&
        event.target.team === 1
      )
        expected.add(event.source.id);
    });
    trial.telemetry!.attach(engine);
    while (!engine.result) {
      engine.step();
      trial.telemetry!.sample();
    }
    expect(trial.telemetry!.snapshot().cavalryAttackerIds).toEqual(
      [...expected].sort((a, b) => a - b),
    );
    expect(expected.size).toBeGreaterThan(0);
  });
  it("pause and fixed-step speed affect wall time only", () => {
    const one = session("A"),
      four = session("A");
    four.dispatch({ type: "speed" });
    four.dispatch({ type: "speed" });
    one.dispatch({ type: "pause" });
    one.advance(10);
    expect(one.tick).toBe(0);
    one.dispatch({ type: "pause" });
    for (let i = 0; i < 400; i++) one.advance(0.05);
    for (let i = 0; i < 100; i++) four.advance(0.05);
    expect(one.tick).toBe(four.tick);
    expect(one.telemetry!.snapshot()).toEqual(four.telemetry!.snapshot());
  });
  it("never accesses real player storage and validates isolated options/actions", () => {
    const getItem = vi.fn(() => {
      throw new Error("must not read player storage");
    });
    const setItem = vi.fn(() => {
      throw new Error("must not save trial");
    });
    vi.stubGlobal("localStorage", { getItem, setItem });
    const trial = session();
    finish(trial);
    trial.dispatch({ type: "menu" });
    trial.dispatch({ type: "choose", id: "C" });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(parseTrialOptions(new URLSearchParams())).toBeNull();
    expect(
      parseTrialOptions(new URLSearchParams("trial=invalid&seed=-1&hero=bad")),
    ).toEqual({ trialId: null, seed: 1, hero: "warrior" });
    expect(
      readTrialAction({
        dataset: { trialAction: "choose", id: "bad" },
      } as unknown as HTMLButtonElement),
    ).toBeNull();
  });
  it.each(["A", "B", "C"] as const)(
    "renders every live soldier in %s at every LOD without changing HP",
    (id) => {
      const context = new Proxy({}, { get: () => () => undefined });
      const canvas = () => ({
        width: 0,
        height: 0,
        dataset: {},
        getContext: () => context,
      });
      vi.stubGlobal("document", { createElement: canvas });
      const trial = session(id),
        renderer = new BattleRenderer(canvas() as unknown as HTMLCanvasElement);
      const draw = vi
        .spyOn(renderer.cache, "draw")
        .mockImplementation(() => {});
      for (let i = 0; i < 150; i++) trial.step();
      const hp = trial.engine!.store.units.map((u) => u.hp);
      for (const lod of [0, 1, 2, 3, 4] as const) {
        renderer.render(trial.engine!.view, false, lod);
        const live = trial.engine!.store.alive.reduce(
          (n, count) => n + count,
          0,
        );
        expect(renderer.audit.drawnSoldiers).toBe(live);
        expect(renderer.audit.drawnHero).toBe(
          Number(trial.engine!.hero.hp > 0),
        );
        expect(trial.engine!.store.units.map((u) => u.hp)).toEqual(hp);
      }
      expect(draw).toHaveBeenCalled();
    },
  );
});
