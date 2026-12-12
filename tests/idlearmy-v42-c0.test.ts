import { expect, it } from "vitest";
import { behaviorOf, type MeleeBehavior } from "../src/battle-core/melee-behavior";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { meleeArchitectureConfiguration, snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { rejoinScenario } from "../src/idlearmy/data/b5-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";

const shield: MeleeBehavior = {
  weapon: "short", range: 13, preferredGap: 2, ranks: 2, cohesionRadii: 14, wingRadii: 4,
  flankFormation: false, supportFromRear: false,
};

it("C.0 runs the common B.5.1 simulation with identical results when rule hooks are empty", () => {
  const input = rejoinScenario("A");
  const a = new ScenarioBattle(input), b = new ScenarioBattle(withBattleRules(input, meleeArchitectureConfiguration));
  const frame = ({ battle }: ScenarioBattle) => battle.store.units.map(u => [u.id, u.x, u.y, u.hp, u.target, u.attackAt]);
  while (a.battle.acceptsCommands) {
    a.advance(); b.advance();
    expect(frame(b)).toEqual(frame(a));
  }
  expect(b.summary().outcome).toEqual(a.summary().outcome);
  expect(b.summary().events).toEqual(a.summary().events);
  a.dispose(); b.dispose();
}, 20000);

it("C.0 binds an explicit opted-in style to independent units and their formation", () => {
  const setup = scenarioSetup(rejoinScenario("A"));
  const blue = setup.armies[0];
  const armies = [{ ...blue, progress: { ...blue.progress,
    formations: blue.progress.formations.map(f => ({ ...f, kind: "shield" as const })) } }, setup.armies[1]] as const;
  expect(() => new ArmyBattle({ ...setup, armies })).toThrow(/Invalid formation/);
  const makeConfig = (style: MeleeBehavior) => ({
    ...meleeArchitectureConfiguration, rules: { ...meleeArchitectureConfiguration.rules, meleeBehaviors: { shield: style } },
  });
  expect(() => snapshotBattleConfiguration(makeConfig({ ...shield, supportFromRear: true }))).toThrow(/meleeBehaviors/);
  expect(() => snapshotBattleConfiguration(makeConfig({ ...shield, range: Infinity }))).toThrow(/range/);
  const configuration = snapshotBattleConfiguration(makeConfig(shield));
  const battle = new ArmyBattle({ ...setup, configuration, armies });
  expect(battle.squads.map(s => s.meleeStyle)).toEqual(["shield", undefined]);
  expect(battle.armies[0].formations[0].progress.kind).toBe("shield");
  for (const unit of battle.store.units.filter(u => u.team === 0)) {
    expect(unit.kind).toBe("infantry");
    expect(unit.stats.range).toBe(13);
    expect(behaviorOf(configuration.rules, unit)).toEqual(shield);
  }
  expect(Object.isFrozen(configuration.rules.meleeBehaviors?.shield)).toBe(true);
});
