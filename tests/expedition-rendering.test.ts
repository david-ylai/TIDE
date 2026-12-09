import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { BattleRenderer } from "../src/expedition/rendering/renderer";
import {
  expeditionUnitVisuals,
  expeditionHeroVisuals,
} from "../src/data/unit-visuals";
import { SpriteAtlas } from "../src/rendering/sprite-atlas";
import { SpriteUnitRenderer } from "../src/rendering/sprite-unit-renderer";
import { UnitFrameCache } from "../src/expedition/rendering/unit-cache";
import { drawPixelUnit } from "../src/expedition/rendering/pixel-unit";
import { simulatedCanvas } from "./fixtures/simulated-canvas";
import type { SoldierVisualView } from "../src/expedition/model";
import {
  newRun,
  newRegimentRun,
  newProgress,
  battleSetup,
} from "../src/expedition/campaign/progress";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("V3 replaceable one-to-one visuals", () => {
  it("independently draws ordinary members, leaders and the hero exactly once at every LOD", () => {
    const context = new Proxy(
      {},
      { get: (_target, key) => (key === "canvas" ? {} : () => undefined) },
    );
    const makeCanvas = () => simulatedCanvas(context, 1366, 768);
    vi.stubGlobal("document", { createElement: makeCanvas });
    const run = newRegimentRun(
      newProgress().profile,
      "warrior",
      "group-render-contract",
    );
    const battle = new BattleEngine({
      ...battleSetup(run),
      enemies: [{ kind: "infantry", count: 17 }],
    });
    battle.store.hurt(
      battle.store.units.find((u) => u.team === 0 && !u.hero && !u.leader)!,
      1e6,
      0,
    );
    battle.store.hurt(
      battle.store.units.find((u) => u.team === 1 && u.leader)!,
      1e6,
      0,
    );
    const live = battle.store.units.filter((u) => u.hp > 0);
    const before = battle.store.units.map((u) => ({
      id: u.id,
      hp: u.hp,
      x: u.x,
      y: u.y,
    }));
    const renderer = new BattleRenderer(
      makeCanvas() as unknown as HTMLCanvasElement,
    );
    const draw = vi.spyOn(renderer.cache, "draw").mockImplementation(() => {});
    for (const lod of [0, 1, 2, 3, 4] as const) {
      draw.mockClear();
      renderer.render(battle.view, false, lod);
      const drawn = draw.mock.calls
        .map((call) => call[1])
        .filter((u) => u.hp > 0);
      expect(drawn.map((u) => u.id).sort((a, b) => a - b)).toEqual(
        live.map((u) => u.id).sort((a, b) => a - b),
      );
      for (const predicate of [
        (u: SoldierVisualView) => !u.hero && !u.leader,
        (u: SoldierVisualView) => !!u.leader,
        (u: SoldierVisualView) => u.hero,
      ])
        expect(drawn.filter(predicate)).toHaveLength(
          live.filter(predicate).length,
        );
      expect(renderer.audit.liveSoldiers).toBe(
        live.filter((u) => !u.hero).length,
      );
      expect(renderer.audit.drawnSoldiers).toBe(renderer.audit.liveSoldiers);
      expect(renderer.audit.drawnHero).toBe(1);
      expect(
        battle.store.units.map((u) => ({ id: u.id, hp: u.hp, x: u.x, y: u.y })),
      ).toEqual(before);
    }
  });
  it("renders distinct pixel silhouettes and animated weapons without image assets", () => {
    const shapes: string[] = [];
    for (const visual of expeditionUnitVisuals) {
      const fillRect = vi.fn();
      const context = new Proxy(
        {},
        {
          get: (_target, key) =>
            key === "fillRect" ? fillRect : () => undefined,
        },
      );
      drawPixelUnit(
        context as CanvasRenderingContext2D,
        visual,
        "player",
        "idle",
        0,
        0,
        0,
      );
      shapes.push(JSON.stringify(fillRect.mock.calls));
      fillRect.mockClear();
      drawPixelUnit(
        context as CanvasRenderingContext2D,
        visual,
        "player",
        "attack",
        0,
        0.5,
        0,
      );
      expect(JSON.stringify(fillRect.mock.calls)).not.toBe(shapes.at(-1));
    }
    expect(new Set(shapes).size).toBe(4);
  });
  it("keeps a bounded directional frame cache and a usable procedural fallback", async () => {
    const fillRect = vi.fn();
    const context = new Proxy(
      {},
      {
        get: (_target, key) =>
          key === "fillRect" ? fillRect : () => undefined,
      },
    );
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context, width: 0, height: 0 }),
    });
    const cache = new UnitFrameCache();
    await cache.ready;
    const frame = cache.get("cavalry", 0, "walk", 4, 0, 0);
    expect(cache.get("cavalry", 0, "walk", 4, 0, Math.PI * 200)).toBe(frame);
    expect(fillRect).toHaveBeenCalled();
    expect(frame.width).toBe(64);
  });
  it("draws the warrior skill at the hero without changing battle health", () => {
    const arc = vi.fn();
    const context = new Proxy(
      {},
      {
        get: (_target, key) =>
          key === "arc" ? arc : key === "canvas" ? {} : () => undefined,
      },
    );
    const makeCanvas = () => simulatedCanvas(context);
    vi.stubGlobal("document", { createElement: () => makeCanvas() });
    const battle = new BattleEngine(
      battleSetup(newRun(newProgress().profile, "warrior", "skill-render")),
    );
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    enemy.x = battle.hero.x;
    enemy.y = battle.hero.y - 50;
    battle.index.rebuild(battle.store.units);
    expect(battle.useSkill()).toBe(true);
    const impact = battle.combat.impacts[0];
    const before = battle.store.units.map((u) => u.hp);
    const renderer = new BattleRenderer(
      makeCanvas() as unknown as HTMLCanvasElement,
    );
    vi.spyOn(renderer.cache, "draw").mockImplementation(() => {});
    renderer.render(battle.view);
    expect(arc).toHaveBeenCalledWith(
      battle.hero.x,
      battle.hero.y,
      impact.radius,
      0,
      Math.PI * 2,
    );
    expect(battle.store.units.map((u) => u.hp)).toEqual(before);
  });
  it("preserves facing when a configured sprite replaces the pixel fallback", async () => {
    const context = {} as CanvasRenderingContext2D;
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context, width: 0, height: 0 }),
    });
    const render = vi
      .spyOn(SpriteUnitRenderer.prototype, "render")
      .mockReturnValue(true);
    const cache = new UnitFrameCache();
    await cache.ready;
    cache.get("cavalry", 0, "walk", 0, 0.5, Math.PI / 2);
    expect(render).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ troopTypeId: "cavalry" }),
      32,
      32,
      "player",
      "walk",
      0,
      0.5,
      Math.PI / 2,
    );
  });
  it("draws every live soldier exactly once at all five LODs", () => {
    const context = new Proxy(
      {},
      { get: (_target, key) => (key === "canvas" ? {} : () => undefined) },
    );
    const makeCanvas = () => simulatedCanvas(context);
    vi.stubGlobal("document", { createElement: () => makeCanvas() });
    const run = newRun(newProgress().profile, "warrior", "render-test");
    run.roster = Array.from({ length: 1000 }, (_, id) => ({
      id,
      kind: "infantry",
      wounded: false,
    }));
    const battle = new BattleEngine({
      ...battleSetup(run),
      enemies: [{ kind: "infantry", count: 1000 }],
    });
    const renderer = new BattleRenderer(
      makeCanvas() as unknown as HTMLCanvasElement,
    );
    const draw = vi.spyOn(renderer.cache, "draw").mockImplementation(() => {});
    for (const lod of [0, 1, 2, 3, 4] as const) {
      draw.mockClear();
      renderer.render(battle.view, true, lod);
      expect(draw).toHaveBeenCalledTimes(2001);
      expect(new Set(draw.mock.calls.map((call) => call[1].id)).size).toBe(
        2001,
      );
      expect(renderer.audit.drawnSoldiers).toBe(2000);
    }
  });
  it("provides all four replaceable silhouettes with all animation states", async () => {
    expect(expeditionUnitVisuals).toHaveLength(4);
    expect(expeditionHeroVisuals.map((v) => v.troopTypeId)).toEqual([
      "warrior",
      "ranger",
      "mage",
    ]);
    expect(new Set(expeditionUnitVisuals.map((v) => v.silhouette)).size).toBe(
      4,
    );
    expect(expeditionUnitVisuals[0].lods[0].sprite).not.toBe(
      expeditionUnitVisuals[1].lods[0].sprite,
    );
    for (const visual of expeditionUnitVisuals) {
      expect(visual.supportedStates).toEqual([
        "idle",
        "walk",
        "attack",
        "hit",
        "death",
      ]);
      expect(Object.keys(visual.lods)).toHaveLength(5);
    }
    await expect(
      new SpriteAtlas(expeditionUnitVisuals).loadAll(),
    ).resolves.toEqual({ total: 0, loaded: 0, failed: 0 });
  });
});
