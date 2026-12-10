import { describe, expect, it } from "vitest";
import type { GameplayEvent } from "../src/battle-core/events";
import type { Point, TerrainKind } from "../src/battle-core/domain";
import { prototypeUnitProfiles as troops } from "../src/idlearmy/data/prototype-battle-rules";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { initialFormation } from "../src/idlearmy/progression";
import { defaultBattleConfiguration, foundationBattleConfiguration } from "../src/idlearmy/battle/runtime";

type DamageEvent = Extract<GameplayEvent, { type: "damage" }>;

function pikeBattle(
  terrain: TerrainKind,
  pikePosition: Point,
  enemyPosition: Point,
  frontPosition?: Point,
  configuration = foundationBattleConfiguration,
) {
  const setup = sandboxSetup("contact");
  const [blue, red] = setup.armies;
  const battle = new ArmyBattle({
    ...setup,
    configuration,
    scene: { terrain },
    armies: [
      {
        ...blue,
        progress: {
          ...blue.progress,
          formations: [
            blue.progress.formations[0],
            initialFormation("support", "spearman"),
          ],
        },
      },
      red,
    ],
    policies: {
      ...setup.policies,
      unitProfile: (formation, role, side) => {
        const profile = setup.policies.unitProfile(formation, role, side);
        return { ...profile, stats: { ...profile.stats, speed: 0 } };
      },
    },
  });
  const [line, support] = battle.armies[0].formations;
  const front = line.soldiers[0];
  const pike = support.soldiers[0];
  const enemy = battle.armies[1].formations[0].soldiers[0];
  for (const unit of battle.store.units)
    if (unit !== pike && unit !== enemy && !(frontPosition && unit === front))
      battle.store.hurt(unit, unit.hp, 0);
  // Remove deployment staggering so the first step can begin the pike's swing.
  Object.assign(pike, pikePosition, { thinkAt: 0, cooldown: 0 });
  Object.assign(enemy, enemyPosition, { cooldown: Infinity });
  if (frontPosition) Object.assign(front, frontPosition, { cooldown: Infinity });

  const hits: DamageEvent[] = [];
  battle.events.subscribe((event) => {
    if (event.type === "damage" && event.sourceId === pike.id) hits.push(event);
  });
  const advancePastWindup = () => {
    const ticks = Math.ceil(pike.stats.windup * battle.hz) + 2;
    for (let i = 0; i < ticks; i++) battle.step();
  };
  return { battle, pike, front, enemy, hits, advancePastWindup };
}

// Both targets are the same distance from the pike. The left ray clips a bridge corner.
const bridgePike = { x: 400, y: 499 };
const bridgeClear = { x: 422, y: 480 };
const bridgeBlocked = { x: 378, y: 480 };

describe("IDLEARMY V4 melee terrain and pike support", () => {
  it("allows a rear pike to hit an enemy across a living front-rank ally", () => {
    const { battle, pike, front, enemy, hits, advancePastWindup } = pikeBattle(
      "plains",
      { x: 480, y: 565 },
      { x: 480, y: 538 },
      { x: 480, y: 551 },
    );
    battle.step();
    expect(pike.attackTarget).toBe(enemy.id);
    expect(pike.attackAt).toBeGreaterThan(battle.time);
    expect(front.x).toBe(pike.x);
    expect(front.x).toBe(enemy.x);
    expect(front.y).toBeLessThan(pike.y);
    expect(front.y).toBeGreaterThan(enemy.y);

    advancePastWindup();
    expect(hits).toEqual([expect.objectContaining({ targetId: enemy.id })]);
    expect(hits[0].amount).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThan(enemy.stats.hp);
    expect(front.hp).toBe(front.stats.hp);
  });

  it("cannot start a pike attack outside its existing reach", () => {
    const { pike, enemy, hits, advancePastWindup } = pikeBattle(
      "plains",
      { x: 480, y: 565 },
      { x: 480, y: 565 - troops.spearman.range - troops.spearman.radius - 1 },
    );
    advancePastWindup();
    expect(pike.target).toBe(enemy.id);
    expect(pike.attackStarted).toBe(-1);
    expect(hits).toHaveLength(0);
  });

  it("blocks windup across a bridge obstacle while allowing the same reach on a clear line", () => {
    const clear = pikeBattle("bridge", bridgePike, bridgeClear);
    const blocked = pikeBattle("bridge", bridgePike, bridgeBlocked);
    expect(blocked.battle.terrain.isFree(blocked.pike, blocked.pike.stats.radius))
      .toBe(true);
    expect(blocked.battle.terrain.isFree(blocked.enemy, blocked.enemy.stats.radius))
      .toBe(true);
    expect(blocked.battle.terrain.canMove(blocked.pike, blocked.enemy, 0))
      .toBe(false);
    expect(clear.battle.terrain.canMove(clear.pike, clear.enemy, 0)).toBe(true);

    blocked.advancePastWindup();
    clear.advancePastWindup();
    expect(blocked.pike.target).toBe(blocked.enemy.id);
    expect(blocked.pike.attackStarted).toBe(-1);
    expect(blocked.hits).toHaveLength(0);
    expect(blocked.enemy.hp).toBe(blocked.enemy.stats.hp);
    expect(clear.pike.attackStarted).toBeGreaterThan(0);
    expect(clear.hits).toEqual([
      expect.objectContaining({ targetId: clear.enemy.id }),
    ]);
    expect(clear.enemy.hp).toBeLessThan(clear.enemy.stats.hp);
  });

  it.each([foundationBattleConfiguration, defaultBattleConfiguration])("rechecks a bridge obstacle at impact ($rulesVersion)", configuration => {
    const { battle, pike, enemy, hits, advancePastWindup } = pikeBattle(
      "bridge",
      bridgePike,
      bridgeClear,
      undefined,
      configuration,
    );
    battle.step();
    expect(pike.attackTarget).toBe(enemy.id);
    expect(pike.attackAt).toBeGreaterThan(battle.time);
    Object.assign(enemy, bridgeBlocked);

    advancePastWindup();
    expect(pike.attackAt).toBe(-1);
    expect(hits).toHaveLength(0);
    expect(enemy.hp).toBe(enemy.stats.hp);
  });
});
