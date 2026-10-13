import { describe, expect, it } from "vitest";
import { CombatSystem } from "../src/expedition/battle/combat";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { BattleEngine } from "../src/expedition/battle/engine";
import { BattleClock } from "../src/expedition/app/battle-clock";
import { TrialSession } from "../src/expedition/trials/session";
import {
  trialSetup,
  trialBudget,
  parseTrialOptions,
} from "../src/expedition/trials/setup";
import { heroSkills } from "../src/expedition/data/hero-skills";
import { heroes } from "../src/expedition/data/balance";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import {
  newRun,
  newProgress,
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import type { HeroKind, UnitKind } from "../src/expedition/model";
import { measureContact } from "./helpers/expedition-duels";

function scene(kind: HeroKind) {
  const store = new SoldierStore(),
    index = new SpatialIndex(),
    terrain = new BattleTerrain("plains");
  const hero = store.add(heroes[kind].kind, 0, 480, 700, {
    hero: true,
    heroKind: kind,
    stats: heroes[kind].stats,
  });
  hero.cooldown = 100;
  const add = (x: number, y: number, type: UnitKind = "infantry") => {
    const u = store.add(type, 1, x, y);
    u.cooldown = 100;
    return u;
  };
  const combat = new CombatSystem(store, index, terrain, kind);
  const tick = (time: number) => {
    index.rebuild(store.units);
    combat.tick(time);
  };
  return { store, index, hero, combat, add, tick };
}
describe("Step 5 skill timing, feedback and target ownership", () => {
  it("returns distinct failures, does not spend cooldown without a target and does not bypass control", () => {
    const s = scene("warrior");
    expect(s.combat.requestSkill(s.hero, 0)).toBe("noTarget");
    expect(s.combat.skillReadyAt).toBe(0);
    s.add(480, 650);
    s.index.rebuild(s.store.units);
    expect(s.combat.requestSkill(s.hero, 0)).toBe("cast");
    expect(s.combat.requestSkill(s.hero, 0)).toBe("cooldown");
    s.hero.control = { untilTick: 1000, immuneUntilTick: 1100 };
    expect(s.combat.requestSkill(s.hero, 13)).toBe("controlled");
    s.store.hurt(s.hero, 1000, 13);
    expect(s.combat.requestSkill(s.hero, 13)).toBe("wounded");
  });
  it("keeps warrior damage local, delayed, bounded and resolves once", () => {
    const s = scene("warrior");
    const targets = Array.from({ length: 20 }, (_, i) =>
      s.add(460 + i * 2, 660),
    );
    const distant = s.add(480, 500);
    s.index.rebuild(s.store.units);
    expect(s.combat.useSkill(s.hero, 0)).toBe(true);
    s.tick(0.35);
    expect(targets.every((u) => u.hp === u.stats.hp)).toBe(true);
    s.tick(0.4);
    expect(targets.filter((u) => u.hp < u.stats.hp)).toHaveLength(
      heroSkills.warrior.targets,
    );
    expect(distant.hp).toBe(distant.stats.hp);
    const damage = s.combat.journal.gameplay.filter(
      (e) => e.type === "skillHit",
    );
    expect(new Set(damage.map((e) => e.targetId)).size).toBe(damage.length);
    s.tick(0.6);
    expect(
      s.combat.journal.gameplay.filter((e) => e.type === "skillHit"),
    ).toHaveLength(damage.length);
  });
  it("cancels a warrior windup when its hero falls", () => {
    const s = scene("warrior"),
      target = s.add(480, 650);
    s.index.rebuild(s.store.units);
    s.combat.useSkill(s.hero, 0);
    s.store.hurt(s.hero, 1000, 0.1);
    s.tick(1);
    expect(target.hp).toBe(target.stats.hp);
    expect(
      s.combat.journal.gameplay.some((e) => e.type === "impactCancelled"),
    ).toBe(true);
  });
  it("aims multiple real arrows at a dense ranged group, never damaging before arrival", () => {
    const s = scene("ranger");
    const near = s.add(480, 640);
    const archers = Array.from({ length: 6 }, (_, i) =>
      s.add(470 + i * 6, 520, "archer"),
    );
    s.index.rebuild(s.store.units);
    expect(s.combat.useSkill(s.hero, 0)).toBe(true);
    expect(s.combat.impacts).toHaveLength(6);
    expect(
      s.combat.impacts.every(
        (i) => i.kind === "volley" && archers.some((u) => u.id === i.target),
      ),
    ).toBe(true);
    const first = Math.min(...s.combat.impacts.map((i) => i.at));
    s.tick(first - 0.001);
    expect(archers.every((u) => u.hp === u.stats.hp)).toBe(true);
    s.tick(2);
    expect(archers.every((u) => u.hp < u.stats.hp)).toBe(true);
    expect(near.hp).toBe(near.stats.hp);
  });
  it.each(["ranger", "mage"] as const)(
    "cancels %s before release, but released shots survive caster death",
    (kind) => {
      for (const released of [false, true]) {
        const s = scene(kind),
          target = s.add(480, 530, "archer");
        s.index.rebuild(s.store.units);
        s.combat.useSkill(s.hero, 0);
        if (released) s.tick(heroSkills[kind].windup);
        s.store.hurt(s.hero, 1000, released ? 0.4 : 0.1);
        s.tick(2);
        expect(target.hp < target.stats.hp).toBe(released);
      }
    },
  );
  it("selects the same dense mage group deterministically and applies only a bounded stagger", () => {
    const run = () => {
      const s = scene("mage");
      s.add(480, 640);
      const cluster = Array.from({ length: 20 }, (_, i) =>
        s.add(470 + i * 2, 530),
      );
      s.index.rebuild(s.store.units);
      s.combat.useSkill(s.hero, 0);
      const target = s.combat.impacts[0].target;
      s.tick(0.7);
      expect(cluster.every((u) => u.hp === u.stats.hp)).toBe(true);
      s.tick(0.8);
      expect(cluster.filter((u) => u.hp < u.stats.hp)).toHaveLength(16);
      expect(
        cluster
          .filter((u) => u.control)
          .every((u) => u.control!.untilTick - 16 <= 5),
      ).toBe(true);
      return {
        target,
        hp: s.store.units.map((u) => u.hp),
        events: s.combat.journal.gameplay.map((e) => [
          e.type,
          e.targetId,
          e.amount,
        ]),
      };
    };
    expect(run()).toEqual(run());
  });
  it.each(["warrior", "ranger", "mage"] as const)(
    "replays %s skills identically at equal ticks under 1/2/4x",
    (hero) => {
      const reports = [1, 2, 4].map((speed) => {
        const trial = new TrialSession({ trialId: "B", hero, seed: 1 });
        const clock = new BattleClock();
        clock.speed = speed as 1 | 2 | 4;
        while (trial.tick < 400 && !trial.engine!.result)
          clock.advance(0.005, () => {
            if ([80, 160, 300].includes(trial.tick))
              trial.dispatch({ type: "skill" });
            return trial.step();
          });
        return trial.snapshot();
      });
      expect(reports[1]).toEqual(reports[0]);
      expect(reports[2]).toEqual(reports[0]);
    },
    20000,
  );
});
describe("Step 5 trial fairness, tempo and lifecycle", () => {
  it("shows real pike stops in the separate bridge showcase with unmodified enemy AI and damage", () => {
    const trial = new TrialSession({
      trialId: "C",
      hero: "warrior",
      seed: 1,
      showcase: true,
      loadout: "pike",
    });
    while (!trial.engine!.result && trial.tick < 3601) trial.step();
    expect(trial.engine!.statistics.cavalry[1].bracedStops).toBeGreaterThan(0);
    expect(trial.engine!.statistics.damage).toBeGreaterThan(0);
    expect(trial.actions).toHaveLength(0);
    expect(trialBudget(trial.options)?.spent).toBe(1000);
  });
  it("resolves simultaneous projectile deaths as one wipe, without duplicate rewards after speed changes", () => {
    const setup = trialSetup("A", "warrior", 1);
    setup.roster = [{ id: 0, kind: "archer", wounded: false }];
    setup.enemies = [{ kind: "archer", count: 1 }];
    const battle = new BattleEngine(setup),
      a = battle.store.units[0],
      b = battle.store.units[1];
    for (const [source, target] of [
      [a, b],
      [b, a],
    ])
      battle.combat.impacts.push({
        id: source.id,
        source: source.id,
        target: target.id,
        x: target.x,
        y: target.y,
        originX: source.x,
        originY: source.y,
        at: 0.05,
        created: 0,
        damage: 1000,
        radius: 0,
        kind: "arrow",
        team: source.team,
        sessionId: battle.sessionId,
        createdTick: 0,
        dueTick: 1,
      });
    battle.step();
    expect(battle.result?.reason).toBe("wipe");
    expect(battle.statistics.kills).toBe(1);
    expect(battle.statistics.casualties).toBe(1);
    const result = battle.result,
      clock = new BattleClock();
    clock.cycleSpeed();
    clock.cycleSpeed();
    clock.advance(1, () => {
      battle.step();
      return !battle.result;
    });
    expect(battle.result).toBe(result);
    expect(battle.statistics.kills).toBe(1);
  });
  it("uses three 1000-gold rosters, stable IDs, exact remaining gold and no extra bonuses", () => {
    for (const loadout of ["line", "flank", "pike"] as const) {
      const options = parseTrialOptions(
        new URLSearchParams(`trial=B&showcase=1&loadout=${loadout}`),
      )!;
      const budget = trialBudget(options)!;
      expect(budget.spent).toBe(1000);
      expect(budget.remaining).toBe(0);
      const setup = trialSetup("B", options.hero, options.seed, options);
      expect(setup.roster).toHaveLength(budget.soldiers);
      expect(new Set(setup.roster.map((u) => u.id)).size).toBe(budget.soldiers);
      expect(setup.bonuses).toEqual({ health: 0, damage: 0, income: 0 });
    }
  });
  it("retains the original trial fixtures when comparison mode is not requested", () => {
    expect(trialSetup("B", "warrior", 1).roster).toHaveLength(104);
    expect(trialSetup("C", "warrior", 1).terrain).toBe("plains");
    expect(
      trialSetup("C", "warrior", 1, { showcase: true, loadout: "pike" })
        .terrain,
    ).toBe("bridge");
    const trial = new TrialSession({
      trialId: null,
      hero: "warrior",
      seed: 1,
      showcase: true,
      loadout: "line",
    });
    trial.dispatch({ type: "loadout", loadout: "flank" });
    trial.dispatch({ type: "choose", id: "B" });
    expect(
      trial.engine!.setup.roster.filter((u) => u.kind === "cavalry"),
    ).toHaveLength(16);
    trial.dispatch({ type: "loadout", loadout: "pike" });
    expect(trial.options.loadout).toBe("flank");
  });
  it("measures actual contact-time deaths in the target windows without adjusting troop stats", () => {
    const regular = measureContact("spearman", "spearman").contactSeconds;
    const heavy = measureContact("infantry", "infantry").contactSeconds;
    const archer = measureContact("infantry", "archer").contactSeconds;
    expect(regular).toBeGreaterThanOrEqual(2);
    expect(regular).toBeLessThanOrEqual(4);
    expect(heavy).toBeGreaterThanOrEqual(4);
    expect(heavy).toBeLessThanOrEqual(7);
    expect(archer).toBeGreaterThanOrEqual(1);
    expect(archer).toBeLessThanOrEqual(3);
  });
  it("keeps the battle running after hero death, settles a final wipe once and restores roster health correctly", () => {
    const progress = newProgress();
    progress.run = newRun(progress.profile, "warrior", "life");
    const run = progress.run;
    beginBattle(run);
    const battle = new BattleEngine(battleSetup(run));
    battle.store.hurt(battle.hero, 1000, 0);
    battle.step();
    expect(battle.result).toBeNull();
    const id = run.roster[0].id;
    const victory = {
      victory: true,
      reason: "victory" as const,
      deadRosterIds: [id],
      kills: 10,
      casualties: 1,
      seconds: 5,
    };
    expect(settleBattle(progress, victory)).toBe(true);
    const gold = run.gold;
    expect(settleBattle(progress, victory)).toBe(false);
    expect(run.gold).toBe(gold);
    nextStage(run);
    const offer = run.pendingOffer!;
    selectRunUpgrade(run, offer.offerId, offer.candidates[0]);
    const next = new BattleEngine(battleSetup(run));
    expect(next.store.units[0].hp).toBe(next.store.units[0].stats.hp * 0.5);
    expect(next.store.units[1].hp).toBe(next.store.units[1].stats.hp);
    for (const u of next.store.units) if (!u.hero) next.store.hurt(u, 10000, 0);
    next.step();
    expect(next.result?.reason).toBe("wipe");
    const result = next.result;
    next.step();
    expect(next.result).toBe(result);
  });
});
