import archivedBaseline from "../artifacts/rework/step-1/baseline.json?raw";
import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import {
  BattleEvents,
  PresentationCursor,
  type GameplayEvent,
} from "../src/expedition/battle/events";
import { canTransitionSoldierState } from "../src/expedition/battle/unit-state";
import { dueTick, isEffectActive } from "../src/expedition/battle/timing";
import { formations } from "../src/expedition/data/formations";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { presentationRules as P } from "../src/expedition/data/presentation";
import { trialSetup } from "../src/expedition/trials/setup";
import { TrialSession } from "../src/expedition/trials/session";
import {
  battleSetup,
  beginBattle,
  newProgress,
  newRun,
  selectFormation,
} from "../src/expedition/campaign/progress";
import {
  migrateExpeditionSave,
  SaveRepository,
  expeditionSaveKey,
} from "../src/expedition/platform/storage";
import type {
  FormationId,
  SoldierState,
  UnitKind,
} from "../src/expedition/model";

const progress = () => {
  const save = newProgress();
  save.run = newRun(save.profile, "warrior", "contracts");
  return save;
};
const oldSave = () => {
  const save = structuredClone(progress()) as unknown as {
    version: number;
    profile: Record<string, unknown>;
    run: Record<string, unknown>;
  };
  save.version = 1;
  delete save.run.selectedFormation;
  return save;
};

describe("Step 2 stable identity and lifecycle", () => {
  it("never removes or reorders a dead soldier and does not reuse IDs", () => {
    const store = new SoldierStore();
    const a = store.add("infantry", 0, 100, 100, { rosterId: 80 });
    const b = store.add("archer", 1, 200, 100);
    store.hurt(a, a.hp, 0.1);
    const c = store.add("spearman", 0, 100, 120, { rosterId: 90 });
    expect([a.id, b.id, c.id]).toEqual([0, 1, 2]);
    expect(store.get(b.id)).toBe(b);
    expect(store.get(-1)).toBeUndefined();
    expect(store.deadRosterIds()).toEqual([80]);
    store.sealDeployment();
    expect(() => (store.units as (typeof a)[]).reverse()).toThrow();
    expect(() => store.add("infantry", 0, 10, 10)).toThrow();
    expect(Reflect.set(a, "id", 99)).toBe(false);
    expect(store.require(b.id)).toBe(b);
  });
  it("emits actual damage, one death and one wound ID under repeated lethal hits", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const facts: GameplayEvent[] = [];
    battle.events.subscribe((event) => facts.push(event));
    const victim = battle.store.units[0];
    const hp = victim.hp;
    battle.store.hurt(victim, hp * 10, 0.1, { sourceId: battle.hero.id });
    battle.store.hurt(victim, hp * 10, 0.2);
    expect(facts.map((event) => event.type)).toEqual(["damage", "death"]);
    expect(facts[0].amount).toBe(hp);
    expect(facts[1].amount).toBe(1);
    expect(battle.statistics.casualties).toBe(1);
    expect(battle.store.deadRosterIds()).toEqual([victim.rosterId]);
    expect(victim.state).toBe("dead");
    expect(victim.attackAt).toBe(-1);
    expect(battle.store.units.length).toBe(177);
    expect(new Set(facts.map((event) => event.eventId)).size).toBe(2);
    expect(
      facts.every(
        (event) => event.sessionId === battle.sessionId && event.tick === 2,
      ),
    ).toBe(true);
    expect(() => battle.store.hurt({ ...victim }, 1, 1)).toThrow(
      "Foreign soldier",
    );
  });
  it.each([NaN, Infinity, -1])(
    "rejects illegal damage %s without changing HP",
    (amount) => {
      const store = new SoldierStore();
      const unit = store.add("infantry", 0, 0, 0);
      expect(() => store.hurt(unit, amount, 0)).toThrow();
      expect(unit.hp).toBe(unit.stats.hp);
    },
  );
  it("rejects duplicate roster IDs and invalid individual stats", () => {
    const store = new SoldierStore();
    store.add("infantry", 0, 0, 0, { rosterId: 1 });
    expect(() => store.add("archer", 0, 0, 0, { rosterId: 1 })).toThrow();
    for (const stats of [
      { hp: NaN },
      { armor: 2 },
      { speed: Infinity },
      { radius: 0 },
    ])
      expect(() => store.add("archer", 0, 0, 0, { stats })).toThrow();
    expect(
      () =>
        new BattleEngine({
          ...trialSetup("A", "warrior", 1),
          roster: [
            { id: 5, kind: "infantry", wounded: false },
            { id: 5, kind: "archer", wounded: false },
          ],
        }),
    ).toThrow();
    const setup = trialSetup("A", "warrior", 1);
    expect(
      () =>
        new BattleEngine({
          ...setup,
          bonuses: { ...setup.bonuses, health: Infinity },
        }),
    ).toThrow();
    expect(
      () =>
        new BattleEngine({
          ...setup,
          enemies: [{ kind: "infantry", count: B.capacity + 1 }],
        }),
    ).toThrow();
    expect(
      () =>
        new BattleEngine({
          ...setup,
          roster: [{ id: 1, kind: "bad" as UnitKind, wounded: false }],
        }),
    ).toThrow();
  });
  it("army wipe wins priority over simultaneous victory even with a living hero", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    for (const unit of battle.store.units)
      if (!unit.hero) battle.store.hurt(unit, unit.hp, 0);
    battle.step();
    expect(battle.result?.reason).toBe("wipe");
    expect(battle.hero.hp).toBeGreaterThan(0);
    const tick = battle.tick;
    battle.step();
    expect(battle.tick).toBe(tick);
  });
  it("state derives from attack timers; cooldown does not freeze movement", () => {
    const store = new SoldierStore();
    const unit = store.add("infantry", 0, 0, 0);
    unit.movementIntent = "marching";
    expect(unit.state).toBe("marching");
    unit.attackAt = 0.2;
    unit.cooldown = 1;
    expect(unit.state).toBe("windingUp");
    store.setTime(0.2);
    unit.attackAt = -1;
    expect(unit.state).toBe("recovering");
    unit.moving = true;
    expect(unit.state).toBe("recovering");
    store.setTime(1);
    expect(unit.state).toBe("marching");
    // Step 4 impact control may enter recovery directly; ordinary cooldown still allows travel.
    unit.control = { untilTick: 24, immuneUntilTick: 48 };
    store.setTime(1.1);
    expect(unit.state).toBe("recovering");
    store.setTime(1.2);
    expect(unit.state).toBe("marching");
    store.hurt(unit, unit.hp, 1);
    expect(unit.state).toBe("dead");
    expect(canTransitionSoldierState("dead", "marching")).toBe(false);
    expect(canTransitionSoldierState("marching", "recovering")).toBe(true);
  });
  it("live battle state transitions and squad orders honor the contracts", () => {
    const battle = new BattleEngine(trialSetup("B", "warrior", 1));
    const states = new Map<number, SoldierState>(
      battle.store.units.map((unit) => [unit.id, unit.state]),
    );
    const violations: string[] = [];
    while (!battle.result) {
      battle.step();
      for (const unit of battle.store.units) {
        if (!canTransitionSoldierState(states.get(unit.id)!, unit.state))
          violations.push(
            `${battle.tick}:${unit.id}:${states.get(unit.id)}->${unit.state}`,
          );
        states.set(unit.id, unit.state);
      }
      for (const squad of battle.squads)
        if (squad.order) {
          if (
            squad.order.holdUntilTick <= squad.order.issuedAtTick ||
            !Number.isFinite(squad.order.destination.x) ||
            !squad.order.invalidWhen.includes("targetDead")
          )
            violations.push(`${battle.tick}:invalid-order:${squad.id}`);
        }
    }
    expect(violations).toEqual([]);
  });
  it("engine impacts become effective at their due tick, not at rendering time", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const enemy = battle.store.units.find((unit) => unit.team === 1)!;
    enemy.x = battle.hero.x;
    enemy.y = battle.hero.y - 20;
    battle.index.rebuild(battle.store.units);
    expect(battle.useSkill()).toBe(true);
    const scheduled = battle.combat.impacts[0];
    const facts: GameplayEvent[] = [];
    battle.events.subscribe((event) => facts.push(event));
    while (battle.tick < scheduled.dueTick) battle.step();
    const resolved = facts.find(
      (event) =>
        event.type === "impactResolved" && event.impactId === scheduled.id,
    );
    expect(resolved?.tick).toBe(scheduled.dueTick);
    expect(
      battle.combat.impacts.some((impact) => impact.id === scheduled.id),
    ).toBe(false);
  });
});

describe("Step 2 gameplay vs presentation contracts", () => {
  it("critical facts survive cosmetic saturation, expiry, and frame rebuilding", () => {
    const battle = new BattleEngine({
      ...trialSetup("A", "warrior", 1),
      enemies: [{ kind: "infantry", count: 200 }],
    });
    const facts: GameplayEvent[] = [];
    battle.events.subscribe((event) => facts.push(event));
    for (const unit of battle.store.units.filter((u) => u.team === 1)) {
      battle.store.hurt(unit, unit.hp, 0.1, { sourceId: battle.hero.id });
      battle.events.present(
        "hit",
        unit.stats.hp,
        0.1,
        battle.hero.id,
        unit.id,
        unit,
      );
    }
    expect(facts.filter((event) => event.type === "death")).toHaveLength(200);
    expect(battle.statistics.kills).toBe(200);
    expect(battle.events.gameplay).toHaveLength(400);
    expect(battle.events.presentation).toHaveLength(
      P.maxNormalPerTick + P.maxDeathPerTick,
    );
    expect(battle.events.presentation.length).toBeLessThanOrEqual(B.maxEffects);
    battle.events.expire(1);
    expect(battle.events.presentation).toHaveLength(0);
    expect(battle.statistics.kills).toBe(200);
    const count = facts.length;
    battle.events.beginTick();
    expect(facts).toHaveLength(count);
    expect(battle.events.gameplay).toHaveLength(0);
  });
  it("cursors deduplicate one-shot effects across UI rebuild and reset only for a new session", () => {
    const cursor = new PresentationCursor();
    const events = new BattleEvents("one");
    events.present("skill", 85, 0.1, 1, 2, { x: 10, y: 20 });
    expect(cursor.consume("one", events.presentation)).toHaveLength(1);
    expect(cursor.consume("one", [...events.presentation])).toHaveLength(0);
    const next = new BattleEvents("two");
    next.present("skill", 85, 0.1, 1, 2, { x: 10, y: 20 });
    expect(cursor.consume("two", next.presentation)).toHaveLength(1);
    expect(cursor.consume("two", events.presentation)).toHaveLength(0);
  });
  it("scheduled impacts resolve once in their session and stale-session impacts cannot deal damage", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const enemy = battle.store.units.find((unit) => unit.team === 1)!;
    enemy.x = battle.hero.x;
    enemy.y = battle.hero.y - 20;
    battle.index.rebuild(battle.store.units);
    const facts: GameplayEvent[] = [];
    battle.events.subscribe((event) => facts.push(event));
    expect(battle.useSkill()).toBe(true);
    expect(battle.useSkill()).toBe(false);
    const impact = battle.combat.impacts[0];
    expect(impact.sessionId).toBe(battle.sessionId);
    expect(impact.createdTick).toBe(0);
    expect(impact.dueTick).toBe(dueTick(impact.at, 0));
    battle.combat.tick(impact.at);
    battle.combat.tick(impact.at);
    expect(
      facts.filter(
        (e) => e.type === "impactResolved" && e.impactId === impact.id,
      ),
    ).toHaveLength(1);
    const other = new BattleEngine(trialSetup("A", "warrior", 1));
    other.combat.impacts.push({ ...impact, sessionId: battle.sessionId });
    const hp = other.store.units.map((unit) => unit.hp);
    other.combat.tick(0);
    expect(other.store.units.map((unit) => unit.hp)).toEqual(hp);
    expect(other.combat.impacts).toHaveLength(0);
    expect(
      other.events.gameplay.some((e) => e.type === "impactCancelled"),
    ).toBe(true);
  });
  it("buff/control expiry is end-exclusive and never crosses battle sessions", () => {
    const effect = {
      effectId: "a",
      sessionId: "one",
      sourceId: 1,
      targetId: 2,
      type: "control" as const,
      startsAtTick: 5,
      expiresAtTick: 10,
    };
    expect(
      [4, 5, 9, 10].map((tick) => isEffectActive(effect, "one", tick)),
    ).toEqual([false, true, true, false]);
    expect(isEffectActive(effect, "two", 6)).toBe(false);
    expect(
      isEffectActive({ ...effect, expiresAtTick: Infinity }, "one", 6),
    ).toBe(false);
    expect(() => dueTick(Infinity, 0)).toThrow();
  });
  it("BattleView exposes frozen, live visual facades without damage or AI APIs", () => {
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const view = battle.view,
      unit = view.store.units[0];
    expect("hurt" in view.store).toBe(false);
    expect("useSkill" in view.combat).toBe(false);
    expect("target" in unit).toBe(false);
    expect("members" in unit).toBe(false);
    expect(Reflect.set(unit, "hp", 0)).toBe(false);
    expect(Reflect.set(unit.stats, "damage", 10000)).toBe(false);
    expect(() => (view.store.units as unknown[]).splice(0, 1)).toThrow();
    const ids = view.store.units.map((u) => u.id);
    const hp = unit.hp;
    battle.store.hurt(battle.store.require(unit.id), 1, 0.1);
    expect(unit.hp).toBe(hp - 1);
    battle.step();
    expect(view.tick).toBe(1);
    expect(view.store.units.map((u) => u.id)).toEqual(ids);
    expect(view).toBe(battle.view);
  });
});

describe("Step 2 formations and save migration", () => {
  it.each(Object.keys(formations) as FormationId[])(
    "%s changes setup geometry, not roster, stats or population",
    (formation) => {
      const save = progress(),
        run = save.run!;
      const before = structuredClone(run.roster);
      expect(selectFormation(run, formation)).toBe(true);
      const setup = battleSetup(run),
        battle = new BattleEngine(setup);
      expect(battle.setup.formation).toBe(formation);
      expect(run.roster).toEqual(before);
      expect(battle.store.alive[0]).toBe(before.length);
      expect(new Set(battle.store.units.map((u) => u.id)).size).toBe(
        battle.store.units.length,
      );
      const normal = new BattleEngine({ ...setup, formation: "standard" });
      for (const unit of battle.store.units.filter(
        (u) => u.team === 0 && !u.hero,
      )) {
        expect(unit.stats).toEqual(
          normal.store.units.find((u) => u.rosterId === unit.rosterId)!.stats,
        );
      }
      expect(migrateExpeditionSave(save).run?.selectedFormation).toBe(
        formation,
      );
      beginBattle(run);
      expect(selectFormation(run, "standard")).toBe(true);
      run.phase = "result";
      expect(selectFormation(run, "standard")).toBe(false);
    },
  );
  it("shield wall puts armored infantry ahead of pikes and archer guard puts infantry on the sides", () => {
    const run = progress().run!;
    const base = battleSetup(run);
    const shield = new BattleEngine({ ...base, formation: "shieldWall" });
    const frontY = (kind: "spearman" | "infantry" | "archer") =>
      Math.min(
        ...shield.store.units
          .filter((u) => u.team === 0 && !u.hero && u.kind === kind)
          .map((u) => u.y),
      );
    expect(frontY("infantry")).toBeLessThan(frontY("spearman"));
    expect(frontY("spearman")).toBeLessThan(frontY("archer"));
    const guard = new BattleEngine({ ...base, formation: "archerGuard" });
    const infantry = guard.squads.filter(
      (s) => s.team === 0 && s.kind === "infantry",
    );
    expect(infantry[0].x).toBeLessThan(B.width * 0.3);
    expect(infantry[1].x).toBeGreaterThan(B.width * 0.7);
  });
  it("v1 defaults missing safe fields, preserves roster and resources, and does not mutate input", () => {
    const old = oldSave();
    const expected = structuredClone(old);
    delete old.profile.completedRuns;
    delete old.profile.upgrades;
    delete old.run.bonuses;
    delete old.run.nextSoldierId;
    delete old.run.banked;
    const result = migrateExpeditionSave(old);
    expect(result.version).toBe(7);
    expect(result.run?.selectedFormation).toBe("standard");
    expect(
      result.run?.roster.map(({ id, kind, wounded }) => ({
        id,
        kind,
        wounded,
      })),
    ).toEqual(expected.run.roster);
    expect(result.run?.gold).toBe(expected.run.gold);
    expect(result.run?.bonuses).toEqual({ health: 0, damage: 0, income: 0 });
    expect(result.profile.upgrades).toEqual({
      vitality: 0,
      weapons: 0,
      logistics: 0,
    });
    expect(old.version).toBe(1);
    expect(old.run.selectedFormation).toBeUndefined();
  });
  it("interrupted v1 battle restores preparation without rewards or settlement", () => {
    const old = oldSave();
    old.run.phase = "battle";
    const migrated = migrateExpeditionSave(old);
    expect(migrated.run?.phase).toBe("preparation");
    expect(migrated.run?.gold).toBe(120);
    expect(migrated.profile.points).toBe(0);
    expect(migrated.profile.completedRuns).toBe(0);
    expect(migrated.run?.result).toBeNull();
  });
  it.each([NaN, Infinity, -1, 1.5])(
    "rejects illegal save numbers %s",
    (gold) => {
      const save = progress();
      save.run!.gold = gold;
      expect(() => migrateExpeditionSave(save)).toThrow();
    },
  );
  it("rejects duplicate IDs, invalid formation and missing required v2 fields", () => {
    const save = progress();
    save.run!.roster[1].id = save.run!.roster[0].id;
    expect(() => migrateExpeditionSave(save)).toThrow();
    const old = oldSave();
    old.run.selectedFormation = "invalid";
    expect(() => migrateExpeditionSave(old)).toThrow();
    const missing = oldSave();
    missing.version = 2;
    expect(() => migrateExpeditionSave(missing)).toThrow();
    expect(() =>
      migrateExpeditionSave({ ...progress(), version: "2" }),
    ).toThrow();
  });
  it.each(['{"version":999}', '{"version":', '{"version":2,"profile":{}}'])(
    "preserves unreadable raw saves %s",
    (raw) => {
      const writes: string[] = [];
      const repository = new SaveRepository({
        getItem: () => raw,
        setItem: (_key, value) => writes.push(value),
      });
      const save = repository.load();
      expect(repository.warning).not.toBe("");
      expect(repository.save(save)).toBe(false);
      expect(writes).toHaveLength(0);
    },
  );
  it("validates before saving; battle serialization is not silently changed to preparation", () => {
    const values = new Map<string, string>();
    const repository = new SaveRepository({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    });
    const save = progress();
    beginBattle(save.run!);
    expect(repository.save(save)).toBe(true);
    expect(JSON.parse(values.get(expeditionSaveKey)!).run.phase).toBe("battle");
    expect(repository.load().run?.phase).toBe("preparation");
    const before = values.get(expeditionSaveKey);
    save.run!.gold = NaN;
    expect(repository.save(save)).toBe(false);
    expect(values.get(expeditionSaveKey)).toBe(before);
  });
});

describe("Step 3 preserves archived inputs and deterministic replay, not obsolete movement outputs", () => {
  const baseline = JSON.parse(archivedBaseline) as {
    rows: ReturnType<TrialSession["snapshot"]>[];
  };
  it.each(["A", "B", "C"] as const)(
    "%s retains baseline inputs and population; new movement replays exactly",
    (id) => {
      const trial = new TrialSession({ trialId: id, hero: "warrior", seed: 1 });
      while (!trial.engine!.result) trial.step();
      const archived = baseline.rows.find((row) => row.options.trialId === id)!;
      const actual = trial.snapshot();
      expect(actual.options).toEqual(archived.options);
      expect(actual.metrics!.peakLiveSoldiers).toBe(
        archived.metrics!.peakLiveSoldiers,
      );
      expect(actual.result?.reason).not.toBe("timeout");
      const replay = new TrialSession({
        trialId: id,
        hero: "warrior",
        seed: 1,
      });
      while (!replay.engine!.result) replay.step();
      expect(replay.snapshot().metrics).toEqual(actual.metrics);
      expect(replay.snapshot().result).toEqual(actual.result);
    },
  );
});
