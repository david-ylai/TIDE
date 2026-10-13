import { describe, expect, it } from "vitest";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { stages } from "../src/data/stages";
import { CanvasRenderer } from "../src/rendering/canvas-renderer";

describe("Battle remains", () => {
  it("keeps one non-colliding rendered remain for every dead soldier", () => {
    const campaign = createDefaultCampaign(808);
    campaign.armyRoster = { swordsman: 8, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, stages[0], "standard");
    const playerGroup = engine.battle.playerGroups[0];
    const enemyGroup = engine.battle.enemyGroups[0];
    const playerIds = engine.store.livingSoldiersInGroup(playerGroup.id, 3);
    const enemyIds = engine.store.livingSoldiersInGroup(enemyGroup.id, 2);
    engine.store.markBatchDead(playerIds, 1);
    engine.store.markBatchDead(enemyIds, 1);
    playerGroup.aliveCount -= playerIds.length;
    enemyGroup.aliveCount -= enemyIds.length;
    engine.store.updateDying(1);

    const renderer = createRenderer();
    renderer.render({
      campaign,
      ui: createDefaultUi(),
      battle: engine.battle,
      soldierStore: engine.store,
      interpolation: 0
    });

    expect(renderer.getRenderedRemainsCount()).toBe(5);
    expect(renderer.getRenderedSoldierCount()).toBe(engine.store.getAliveCount());
    expect(engine.store.countDead()).toBe(5);
  });
});

function createRenderer(): CanvasRenderer {
  const renderer = new CanvasRenderer();
  const values: Record<PropertyKey, unknown> = {};
  const context = new Proxy(values, {
    get(target, property) {
      if (Reflect.has(target, property)) return Reflect.get(target, property);
      return () => undefined;
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  }) as unknown as CanvasRenderingContext2D;
  const canvas = {
    width: 1200,
    height: 1600,
    style: {},
    getContext: () => context
  } as unknown as HTMLCanvasElement;
  renderer.initialize(canvas);
  return renderer;
}
