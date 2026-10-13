import { describe, expect, it } from "vitest";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { CombatSystem } from "../src/expedition/battle/combat";
import { RunEffects } from "../src/expedition/battle/run-effects";
import { BattleEvents } from "../src/expedition/battle/events";
import {
  isBracedAgainst,
  chargeTargets,
  canCharge,
} from "../src/expedition/battle/charge";
import {
  braceExtension,
  chargeOptions,
  reformRider,
} from "../src/expedition/battle/run-tactics";
import { piercingPath } from "../src/expedition/battle/run-projectiles";
import { moveArmy } from "../src/expedition/battle/movement";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  newProgress,
  newRun,
  battleSetup,
} from "../src/expedition/campaign/progress";
import { rewardRules as R } from "../src/expedition/data/run-upgrades";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { heroSkills } from "../src/expedition/data/hero-skills";
import type { HeroKind, Soldier } from "../src/expedition/model";
import type { RunUpgradeStacks } from "../src/expedition/run-upgrade-model";

function fixture(upgrades: RunUpgradeStacks = {}, hero: HeroKind = "warrior") {
  const store = new SoldierStore(),
    index = new SpatialIndex(),
    terrain = new BattleTerrain("plains");
  const events = new BattleEvents("effects-test");
  const effects = new RunEffects(upgrades);
  const combat = new CombatSystem(
    store,
    index,
    terrain,
    hero,
    undefined,
    events,
    effects,
  );
  const tick = (time: number) => {
    index.rebuild(store.units);
    combat.tick(time);
  };
  return { store, index, terrain, events, effects, combat, tick };
}
function attack(source: Soldier, target: Soldier, at: number) {
  source.attackTarget = target.id;
  source.attackAt = at;
  source.target = target.id;
  source.cooldown = Infinity;
}
describe("Step 6 real combat effects", () => {
  it("shield protection is spatial, non-stacking by provider and stops outside its radius", () => {
    const f = fixture({ "shield-cover": 2 });
    const protectedUnit = f.store.add("archer", 0, 480, 500);
    f.store.add("infantry", 0, 495, 500);
    f.store.add("infantry", 0, 465, 500);
    const attacker = f.store.add("spearman", 1, 480, 520);
    const before = protectedUnit.hp;
    attack(attacker, protectedUnit, 1);
    f.tick(1);
    expect(before - protectedUnit.hp).toBeCloseTo(
      attacker.stats.damage * (1 - protectedUnit.stats.armor) * 0.8,
    );
    protectedUnit.x = 800;
    f.tick(2);
    expect(f.combat.guards.reduction(protectedUnit, 2)).toBe(0);
  });
  it("combined arms requires both troop types alive nearby, not an unconditional buff", () => {
    const f = fixture({ "combined-arms": 1 });
    const u = f.store.add("infantry", 0, 480, 500);
    const pike = f.store.add("spearman", 0, 490, 500);
    const archer = f.store.add("archer", 0, 450, 500);
    f.tick(1);
    expect(f.combat.guards.reduction(u, 1)).toBe(0.1);
    f.store.hurt(pike, 1000, 1);
    f.tick(2);
    expect(f.combat.guards.reduction(u, 2)).toBe(0);
    expect(archer.hp).toBe(archer.stats.hp);
  });
  it("holding grants one enhanced strike, movement and knockback reset it", () => {
    const f = fixture({ "hold-counter": 1 });
    const u = f.store.add("infantry", 0, 480, 500),
      enemy = f.store.add("infantry", 1, 480, 486, { stats: { hp: 1000 } });
    f.tick(0);
    f.tick(1.6);
    const before = enemy.hp;
    attack(u, enemy, 1.7);
    f.tick(1.7);
    expect(before - enemy.hp).toBeCloseTo(
      u.stats.damage * 1.35 * (1 - enemy.stats.armor),
    );
    expect(f.combat.guards.heldStrike(u, 1.8)).toBe(1);
    f.tick(2);
    u.moving = true;
    f.tick(4);
    u.moving = false;
    expect(f.combat.guards.heldStrike(u, 4.1)).toBe(1);
    f.tick(6);
    f.events.publish({ type: "knockback", amount: 2 }, 6, enemy.id, u.id, u);
    expect(f.combat.guards.heldStrike(u, 6.1)).toBe(1);
  });
  it("steady pikes extend only prepared frontal interception, never sides or moving pikes", () => {
    const f = fixture({ "steady-pike": 1 });
    const p = f.store.add("spearman", 0, 480, 500),
      rider = f.store.add("cavalry", 1, 480, 470);
    p.brace = { heading: 0, readyAt: 0 };
    expect(isBracedAgainst(p, rider, 1)).toBe(false);
    expect(isBracedAgainst(p, rider, 1, braceExtension(p, f.effects))).toBe(
      true,
    );
    rider.x = 510;
    rider.y = 500;
    expect(isBracedAgainst(p, rider, 1, braceExtension(p, f.effects))).toBe(
      false,
    );
    rider.x = 480;
    rider.y = 470;
    p.moving = true;
    expect(isBracedAgainst(p, rider, 1, braceExtension(p, f.effects))).toBe(
      false,
    );
  });
  it("pike retaliation adds one real hit with a per-soldier cooldown", () => {
    const f = fixture({ "pike-retaliation": 1 });
    const p = f.store.add("spearman", 0, 480, 500);
    p.brace = { heading: 0, readyAt: 0 };
    const riders = [0, 1].map(() =>
      f.store.add("cavalry", 1, 480, 480, { stats: { hp: 1000, armor: 0 } }),
    );
    for (const r of riders) {
      r.chargeDistance = B.chargeRunup;
      r.heading = Math.PI;
    }
    f.tick(1);
    const damages = f.events.gameplay.filter(
      (e) => e.type === "damage" && e.sourceId === p.id,
    );
    expect(damages).toHaveLength(3);
    expect(damages[1].amount).toBeCloseTo(p.stats.damage * 0.6);
  });
  it("piercing arrows hit real intervening bodies once, miss off-path targets and cap at two", () => {
    const f = fixture({ "piercing-arrows": 1 });
    const a = f.store.add("archer", 0, 480, 600);
    const victims = [510, 470, 430].map((y) =>
      f.store.add("infantry", 1, 480, y, { stats: { hp: 1000, armor: 0 } }),
    );
    const offPath = f.store.add("infantry", 1, 495, 510);
    attack(a, victims[0], 1);
    f.tick(1);
    const arrow = f.combat.impacts[0];
    expect(arrow.projectilePath).toBeDefined();
    for (let time = 1.05; time < 2; time += 0.05) f.tick(time);
    expect(victims[0].hp).toBe(1000 - a.stats.damage);
    expect(victims[1].hp).toBeCloseTo(1000 - a.stats.damage * 0.55);
    expect(victims[2].hp).toBe(1000);
    expect(offPath.hp).toBe(offPath.stats.hp);
    expect(arrow.projectilePath!.hitIds).toEqual([
      victims[0].id,
      victims[1].id,
    ]);
  });
  it("piercing arrows do not home after launch, and enemies can leave the line", () => {
    const f = fixture({ "piercing-arrows": 1 });
    const a = f.store.add("archer", 0, 480, 600),
      target = f.store.add("infantry", 1, 480, 500);
    attack(a, target, 1);
    f.tick(1);
    target.x = 550;
    for (let time = 1.05; time < 2; time += 0.05) f.tick(time);
    expect(target.hp).toBe(target.stats.hp);
    expect(piercingPath({ ...a, team: 1 }, target, f.effects)).toBeUndefined();
  });
  it("every fourth archer shot adds exactly one delayed projectile, not multiplied army damage", () => {
    const f = fixture({ "focused-volley": 1 });
    const a = f.store.add("archer", 0, 480, 600),
      target = f.store.add("infantry", 1, 480, 500, {
        stats: { hp: 1000, armor: 0 },
      });
    for (const time of [1, 2, 3, 4]) {
      attack(a, target, time);
      f.tick(time);
    }
    const extra = f.combat.impacts.filter(
      (i) => i.upgradeId === "focused-volley",
    );
    expect(extra).toHaveLength(1);
    expect(extra[0].damage).toBe(a.stats.damage * 0.7);
    expect(extra[0].launchAt).toBeGreaterThan(4);
    f.tick(5);
    const extraHit = f.events.gameplay.find(
      (e) =>
        e.type === "damage" && Math.abs(e.amount - a.stats.damage * 0.7) < 1e-8,
    );
    expect(extraHit).toBeDefined();
  });
  it("breakthrough enlarges the cone with caps, while prepared pikes still stop it", () => {
    const f = fixture({ breakthrough: 1 });
    const rider = f.store.add("cavalry", 0, 480, 500);
    const victims = [18, 22, 26, 38, 40].map((d, i) =>
      f.store.add("archer", 1, 480 + i * 2, 500 - d),
    );
    f.index.rebuild(f.store.units);
    expect(chargeTargets(rider, victims[0], f.index, f.terrain)).toHaveLength(
      3,
    );
    expect(
      chargeTargets(
        rider,
        victims[0],
        f.index,
        f.terrain,
        chargeOptions(rider, f.effects),
      ),
    ).toHaveLength(4);
    const p = f.store.add("spearman", 1, 480, 480, { stats: { hp: 1000 } });
    p.brace = { heading: Math.PI, readyAt: 0 };
    p.heading = Math.PI;
    rider.chargeDistance = B.chargeRunup;
    attack(rider, p, 1);
    f.tick(1);
    expect(rider.chargeDistance).toBe(0);
    expect(f.events.gameplay.some((e) => e.type === "chargeBlocked")).toBe(
      true,
    );
  });
  it("successful cavalry impact activates a real withdrawal destination without refunding cooldown or runup", () => {
    const run = newRun(newProgress().profile, "warrior", "reform");
    run.roster = [{ id: 0, kind: "cavalry", wounded: false }];
    const battle = new BattleEngine({
      ...battleSetup(run),
      enemies: [{ kind: "archer", count: 1 }],
      runUpgrades: { "rider-reform": 1 },
    });
    const rider = battle.store.units.find((u) => u.team === 0 && !u.hero)!;
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    rider.x = 480;
    rider.y = 500;
    enemy.x = 480;
    enemy.y = 482;
    rider.heading = 0;
    rider.chargeDistance = B.chargeRunup;
    enemy.hp = 1000;
    attack(rider, enemy, 1);
    battle.index.rebuild(battle.store.units);
    battle.combat.tick(1);
    expect(rider.recharge).toBeDefined();
    expect(rider.recharge!.y).toBeGreaterThan(500);
    expect(rider.chargeReadyAt).toBe(6);
    expect(canCharge(rider, 2, battle.terrain)).toBe(false);
    const before = rider.y;
    moveArmy(
      battle.store,
      battle.squads,
      battle.hero,
      battle.index,
      battle.terrain,
      2.1,
      0.05,
      battle.formation,
    );
    expect(rider.y).toBeGreaterThan(before);
    expect(
      reformRider(
        { ...rider, team: 1 },
        2,
        new RunEffects({ "rider-reform": 1 }),
        battle.terrain,
      ),
    ).toBe(false);
  });
  it("guardian slash protects only nearby friends temporarily and total protection is capped", () => {
    const f = fixture({ "guardian-slash": 1, "shield-cover": 2 });
    const hero = f.store.add("infantry", 0, 480, 500, {
      hero: true,
      heroKind: "warrior",
    });
    const u = f.store.add("archer", 0, 485, 500);
    f.store.add("infantry", 0, 495, 500);
    const remote = f.store.add("archer", 0, 800, 800);
    f.store.add("infantry", 1, 480, 470);
    f.index.rebuild(f.store.units);
    expect(f.combat.requestSkill(hero, 1)).toBe("cast");
    f.tick(1);
    expect(f.combat.guards.reduction(u, 1)).toBe(R.damageReductionCap);
    expect(f.combat.guards.reduction(remote, 1)).toBe(0);
    f.tick(4.1);
    expect(f.combat.guards.reduction(u, 4.1)).toBe(0.2);
  });
  it("ranger hunting bonus only strengthens skill hits against actually pressured targets", () => {
    const damage = (pressed: boolean) => {
      const f = fixture({ "hunting-volley": 1 }, "ranger");
      const hero = f.store.add("archer", 0, 480, 600, {
        hero: true,
        heroKind: "ranger",
      });
      const target = f.store.add("archer", 1, 480, 450, {
        stats: { hp: 1000, armor: 0 },
      });
      target.movementIntent = pressed ? "engaging" : "holding";
      f.index.rebuild(f.store.units);
      f.combat.requestSkill(hero, 0);
      for (let t = 0; t < 2; t += 0.05) f.tick(t);
      return 1000 - target.hp;
    };
    expect(damage(true)).toBeCloseTo(damage(false) * 1.25);
  });
  it("mage aftershock stays at the original blast point, is delayed and cannot recur", () => {
    const f = fixture({ "blast-aftershock": 1 }, "mage");
    const hero = f.store.add("archer", 0, 480, 600, {
      hero: true,
      heroKind: "mage",
    });
    const target = f.store.add("infantry", 1, 480, 450, {
      stats: { hp: 1000, armor: 0 },
    });
    f.index.rebuild(f.store.units);
    f.combat.requestSkill(hero, 0);
    const primaryAt = f.combat.impacts[0].at;
    f.tick(primaryAt);
    const echo = f.combat.impacts.find((i) => i.aftershock)!;
    expect(echo.at).toBeCloseTo(primaryAt + 0.6);
    expect(echo.radius).toBe(48);
    target.x = 650;
    const hp = target.hp;
    f.tick(echo.at);
    expect(target.hp).toBe(hp);
    expect(f.combat.impacts).toHaveLength(0);
  });
  it("skill drill shortens only the cooldown and respects its 30% cap", () => {
    const f = fixture({ "skill-drill": 10 });
    const hero = f.store.add("infantry", 0, 480, 500, {
      hero: true,
      heroKind: "warrior",
    });
    f.store.add("infantry", 1, 480, 470);
    f.index.rebuild(f.store.units);
    f.combat.requestSkill(hero, 1);
    expect(f.combat.skillReadyAt).toBeCloseTo(
      1 + heroSkills.warrior.cooldown * 0.7,
    );
  });
  it("aura refresh has a fixed spatial-query budget for 1200 soldiers, with zero queries without an aura", () => {
    for (const active of [false, true]) {
      const f = fixture(active ? { "shield-cover": 1 } : {});
      for (let i = 0; i < 1200; i++)
        f.store.add(
          i % 2 ? "infantry" : "archer",
          0,
          40 + (i % 60) * 14,
          60 + Math.floor(i / 60) * 14,
        );
      f.tick(1);
      expect(f.combat.guards.queriesLastTick).toBe(
        active ? R.auraQueriesPerTick : 0,
      );
      expect(f.store.units).toHaveLength(1200);
    }
  });
  it("omitted and empty upgrade snapshots produce identical baseline movement, damage and events", () => {
    const run = newRun(newProgress().profile, "mage", "base");
    const setup = battleSetup(run);
    const a = new BattleEngine({ ...setup, runUpgrades: undefined }),
      b = new BattleEngine({ ...setup, runUpgrades: {} });
    for (let i = 0; i < 300; i++) {
      a.step();
      b.step();
      if (i % 20 === 0) {
        a.useSkill();
        b.useSkill();
      }
    }
    expect(a.store.units.map((u) => [u.x, u.y, u.hp, u.attackAt])).toEqual(
      b.store.units.map((u) => [u.x, u.y, u.hp, u.attackAt]),
    );
    expect(a.statistics.damage).toBe(b.statistics.damage);
    expect(a.statistics.skills).toEqual(b.statistics.skills);
  });
  it("the renderer receives a read-only piercing flag, never mutable projectile hit state", () => {
    const run = newRun(newProgress().profile, "warrior", "visual-path");
    run.roster = [{ id: 0, kind: "archer", wounded: false }];
    const engine = new BattleEngine({
      ...battleSetup(run),
      enemies: [{ kind: "infantry", count: 1 }],
      runUpgrades: { "piercing-arrows": 1 },
    });
    const archer = engine.store.units.find((u) => !u.team && !u.hero)!;
    const enemy = engine.store.units.find((u) => u.team === 1)!;
    attack(archer, enemy, 1);
    engine.index.rebuild(engine.store.units);
    engine.combat.tick(1);
    const visual = engine.view.combat.impacts[0];
    expect(visual.piercing).toBe(true);
    expect(visual.upgradeId).toBe("piercing-arrows");
    expect(visual.projectilePath).toBeUndefined();
    expect(Reflect.set(visual, "piercing", false)).toBe(false);
    expect(engine.combat.impacts[0].projectilePath).toBeDefined();
  });
});
