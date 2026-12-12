import { describe, expect, it, vi } from "vitest";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import type { ArmyDeployment } from "../src/idlearmy/battle/contracts";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { prototypeUnitProfiles } from "../src/idlearmy/data/prototype-battle-rules";
import { coreUnitKind, initialFormation } from "../src/idlearmy/progression";

function deployGrid(id: string, count: number, firstRow: number): ArmyDeployment {
  const formations = Array.from({ length: count }, (_, index) =>
    initialFormation("company-" + index, "infantry"),
  );
  const positions = Object.fromEntries(formations.map((formation, index) =>
    [formation.id, { x: 120 + (index % 8) * 100, y: firstRow + Math.floor(index / 8) * 58 }],
  ));
  return { progress: { id, formations }, positions };
}

describe("R003 army data", () => {
  it("R003-A/B: deploys player 40 and enemy 41 independently without counting off-roster units", () => {
    const setup = sandboxSetup("contact");
    const blue = deployGrid("blue", 40, 630), red = deployGrid("red", 41, 102);
    const battle = new ArmyBattle({ ...setup, armies: [blue, red] });

    expect(battle.tick).toBe(0);
    expect(battle.armies.map((army) => [army.id, army.side, army.formations.length])).toEqual([
      ["blue", 0, 40], ["red", 1, 41],
    ]);
    expect(battle.store.alive).toEqual([440, 451]);
    expect(new Set(battle.store.units.map((u) => u.id)).size).toBe(891);
    for (const [side, army] of battle.armies.entries())
      for (const formation of army.formations)
        for (const unit of formation.units)
          expect([unit.team, unit.armyId, unit.formationId]).toEqual([side, army.id, formation.progress.id]);

    expect(() => new ArmyBattle({ ...setup, armies: [deployGrid("blue", 41, 630), red] }))
      .toThrow(/Player formation limit exceeded/);
  });

  it.each(["blue", "   "])("R003-B: rejects duplicate or blank army IDs (%j)", (enemyId) => {
    const setup = sandboxSetup("contact");
    const [blue, red] = setup.armies;
    expect(() => new ArmyBattle({ ...setup, armies: [blue, { ...red, progress: { ...red.progress, id: enemyId } }] }))
      .toThrow(/Army IDs must be nonempty and distinct/);
  });

  it("R003-A: casualties stay in the battle and both armies rebuild from unchanged inputs", () => {
    const setup = sandboxSetup("contact");
    const inputs = structuredClone(setup.armies);
    const battle = new ArmyBattle(setup);
    for (const [side, army] of battle.armies.entries()) {
      const formation = army.formations[0], soldier = formation.soldiers[0];
      expect(formation.progress).not.toBe(setup.armies[side].progress.formations[0]);
      expect(battle.store.hurt(soldier, soldier.hp, 0)).toBe(true);
    }
    expect(battle.store.dead).toEqual([1, 1]);
    expect(setup.armies).toEqual(inputs);
    const replay = new ArmyBattle(setup);
    expect(replay.store.alive).toEqual([22, 22]);
    expect(replay.store.units.every((unit) => unit.hp === unit.stats.hp)).toBe(true);
    expect(replay.store.units[0]).not.toBe(battle.store.units[0]);
  });
});

describe("R004 formation data", () => {
  it("R004-A/B: preserves per-formation tier, level, capacity and distinct officer ownership", () => {
    const setup = sandboxSetup("contact");
    const [blue, red] = setup.armies;
    const militia = initialFormation("line", "infantry");
    const veteran = { ...initialFormation("support", "infantry"), level: 30, soldierCount: 20 };
    const advanced = { ...initialFormation("line", "infantry"), tier: "advanced" as const, level: 10, soldierCount: 25 };
    const profile = vi.fn(setup.policies.unitProfile);
    const battle = new ArmyBattle({
      ...setup,
      armies: [
        { ...blue, progress: { ...blue.progress, formations: [militia, veteran] } },
        { ...red, progress: { ...red.progress, formations: [advanced] } },
      ],
      policies: { ...setup.policies, unitProfile: profile },
    });
    const groups = battle.armies.flatMap((army) => army.formations);
    expect(groups.map(({ progress }) => progress)).toEqual([militia, veteran, advanced]);
    expect(groups[0].progress).not.toBe(groups[1].progress);
    expect(groups.map(({ soldiers, units }) => [soldiers.length, units.length])).toEqual([[10, 11], [20, 21], [25, 26]]);
    expect(new Set(groups.map((group) => group.officer.regimentId)).size).toBe(3);
    expect(new Set(groups.flatMap((group) => group.units.map((u) => u.id))).size).toBe(58);
    for (const [index, group] of groups.entries()) {
      const side = index < 2 ? 0 : 1;
      const baseStats = battle.configuration.rules.unitProfiles[coreUnitKind(group.progress.kind)];
      expect(profile).toHaveBeenCalledWith(group.progress, "officer", side, baseStats);
      expect(profile).toHaveBeenCalledWith(group.progress, "soldier", side, baseStats);
      expect(group.units.filter((unit) => unit.role === "officer")).toEqual([group.officer]);
      expect(group.soldiers.every((unit) => unit.role === "soldier" && !unit.leader)).toBe(true);
      expect(new Set(group.units.map((unit) => unit.slotIndex)).size).toBe(group.units.length);
      expect(battle.squads[group.officer.squad].members).toEqual(group.units.map((u) => u.id));
    }
    expect(groups[0].officer.formationId).toBe(groups[2].officer.formationId);
    expect([groups[0].officer.armyId, groups[2].officer.armyId]).toEqual(["blue", "red"]);
  });

  it("R004-B: rejects a duplicated formation ID inside one army", () => {
    const setup = sandboxSetup("contact");
    const [blue, red] = setup.armies;
    expect(() => new ArmyBattle({
      ...setup,
      armies: [
        { ...blue, progress: { ...blue.progress, formations: [blue.progress.formations[0], blue.progress.formations[0]] } },
        red,
      ],
    })).toThrow(/Invalid formation or deployment: line/);
  });
});

describe("R005 soldier data", () => {
  it("R005-A/B: one soldier's HP, stats, position, targets and timing cannot overwrite any other unit", () => {
    const setup = sandboxSetup("contact");
    const input = Object.freeze({ ...prototypeUnitProfiles.infantry });
    const profile = { stats: input, basePower: 1 };
    const battle = new ArmyBattle({ ...setup, policies: { unitProfile: () => profile } });
    const [line, support] = battle.armies[0].formations;
    const focus = line.soldiers[0], enemy = battle.armies[1].formations[0].officer;
    const peers = battle.store.units.filter((unit) => unit !== focus);
    const untouched = structuredClone(peers);
    expect(peers).toContain(line.officer);
    expect(peers).toContain(support.soldiers[0]);
    expect(peers).toContain(enemy);
    expect(peers.every((unit) => unit.stats !== focus.stats)).toBe(true);
    expect(focus).toMatchObject({
      armyId: "blue", formationId: "line", role: "soldier", hp: input.hp,
      stats: input, heading: 0, target: -1, attackTarget: -1, attackAt: -1,
    });
    expect(Reflect.set(focus, "id", enemy.id)).toBe(false);
    expect(battle.store.hurt(focus, 3, 0)).toBe(false);
    Object.assign(focus, {
      x: 410, y: 620, heading: Math.PI / 2, target: enemy.id, attackTarget: enemy.id,
      attackAt: 0.4, attackStarted: 0, cooldown: 0.9, castUntil: 1.3,
    });
    focus.stats.damage += 6;

    expect(battle.tick).toBe(0);
    expect(focus).toMatchObject({
      hp: input.hp - 3, stats: { hp: input.hp, damage: input.damage + 6 },
      x: 410, y: 620, heading: Math.PI / 2, target: enemy.id, attackTarget: enemy.id,
      state: "windingUp", attackAt: 0.4, attackStarted: 0, cooldown: 0.9, castUntil: 1.3,
    });
    expect(peers).toEqual(untouched);
    expect(input).toEqual(prototypeUnitProfiles.infantry);
  });

  it("R005-B: the store rejects the same numeric ID from another battle", () => {
    const setup = sandboxSetup("contact");
    const first = new ArmyBattle(setup), second = new ArmyBattle(setup);
    const local = first.store.units[0], foreign = second.store.units[0];
    expect(local.id).toBe(foreign.id);
    expect(() => first.store.hurt(foreign, 25, 0)).toThrow(/Foreign soldier/);
    expect(local.hp).toBe(local.stats.hp);
    expect(foreign.hp).toBe(foreign.stats.hp);
  });
});
