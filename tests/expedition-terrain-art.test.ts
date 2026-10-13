import { afterEach, describe, expect, it, vi } from "vitest";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { terrains } from "../src/expedition/data/terrains";
import { terrainVisuals } from "../src/expedition/data/terrain-visuals";
import type { TerrainKind } from "../src/expedition/model";
import {
  createTerrainScene,
  isSceneryLocationClear,
} from "../src/expedition/rendering/terrain-scene";
import { createTerrainArt } from "../src/expedition/rendering/terrain-art";
import { BattleRenderer } from "../src/expedition/rendering/renderer";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";

const kinds = Object.keys(terrains) as TerrainKind[];
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Decorative terrain scenes without gameplay changes", () => {
  it("keeps random shrubs off river obstacles and marching trails", () => {
    expect(isSceneryLocationClear("bridge", { x: 200, y: 550 })).toBe(false);
    expect(isSceneryLocationClear("plains", { x: 466, y: 820 })).toBe(false);
    for (const kind of kinds) {
      const bushes = createTerrainScene(kind).props.filter(
        (p) => p.kind === "bush" && p.alpha === 0.55,
      );
      expect(bushes.length).toBeGreaterThan(0);
      expect(bushes.every((p) => isSceneryLocationClear(kind, p))).toBe(true);
    }
  });
  it.each(kinds)(
    "%s has deterministic bounded pixel scenery without touching gameplay definitions or RNG",
    (kind) => {
      const before = JSON.stringify({ terrains, terrainVisuals });
      const random = vi.spyOn(Math, "random");
      const scene = createTerrainScene(kind);
      expect(createTerrainScene(kind)).toEqual(scene);
      expect(JSON.stringify({ terrains, terrainVisuals })).toBe(before);
      expect(random).not.toHaveBeenCalled();
      expect(scene.rects.length).toBeGreaterThan(1000);
      expect(scene.rects.length).toBeLessThan(8000);
      expect(
        scene.props.some((p) => p.kind === "banner" && p.team === "friendly"),
      ).toBe(true);
      expect(scene.props.some((p) => p.team === "enemy")).toBe(true);
      expect(
        scene.rects.every(
          (r) =>
            Number.isFinite(r.x + r.y + r.width + r.height) &&
            r.x >= 0 &&
            r.y >= 0 &&
            r.width > 0 &&
            r.height > 0 &&
            r.x + r.width <= B.width &&
            r.y + r.height <= B.height &&
            r.alpha > 0 &&
            r.alpha <= 1,
        ),
      ).toBe(true);
    },
  );
  it("gives all five biomes distinct scenes and paths while preserving configured effect boundaries", () => {
    const scenes = kinds.map((kind) => createTerrainScene(kind));
    expect(new Set(scenes.map((s) => JSON.stringify(s))).size).toBe(5);
    for (const kind of kinds) {
      const scene = createTerrainScene(kind);
      expect(scene.rects.some((r) => r.layer === "trail")).toBe(true);
      for (const bounds of [
        ...terrains[kind].zones,
        ...terrains[kind].obstacles,
      ]) {
        expect(
          scene.rects.some(
            (r) =>
              (r.layer === "zone" || r.layer === "obstacle") &&
              Math.abs(r.x - bounds.x) <= 1 &&
              Math.abs(r.y - bounds.y) <= 1 &&
              Math.abs(r.width - bounds.width) <= 1 &&
              Math.abs(r.height - bounds.height) <= 1,
          ),
        ).toBe(true);
      }
    }
  });
  it.each(kinds)(
    "%s creates a fixed-size opaque background with restored alpha and no external images",
    (kind) => {
      const fillRect = vi.fn();
      const context = new Proxy(
        {},
        {
          get: (target, key) =>
            key === "fillRect"
              ? fillRect
              : Reflect.has(target, key)
                ? Reflect.get(target, key)
                : () => undefined,
        },
      ) as CanvasRenderingContext2D;
      const canvas = { getContext: () => context, width: 0, height: 0 };
      const createElement = vi.fn(() => canvas);
      vi.stubGlobal("document", { createElement });
      expect(createTerrainArt(kind)).toBe(canvas);
      expect(canvas.width).toBe(B.width);
      expect(canvas.height).toBe(B.height);
      expect(context.globalAlpha).toBe(1);
      expect(createElement).toHaveBeenCalledExactlyOnceWith("canvas");
      expect(fillRect.mock.calls[0]).toEqual([0, 0, B.width, B.height]);
    },
  );
  it("caches each scene across frames and LOD changes without changing battle state or drawing fewer soldiers", () => {
    const context = new Proxy(
      {},
      { get: (_target, key) => (key === "canvas" ? {} : () => undefined) },
    );
    const makeCanvas = () => ({
      getContext: () => context,
      width: 0,
      height: 0,
      dataset: {},
    });
    const createElement = vi.fn(makeCanvas);
    vi.stubGlobal("document", { createElement });
    const battle = new BattleEngine(trialSetup("A", "warrior", 1));
    const renderer = new BattleRenderer(
      makeCanvas() as unknown as HTMLCanvasElement,
    );
    const draw = vi.spyOn(renderer.cache, "draw").mockImplementation(() => {});
    const before = JSON.stringify(battle.store.units);
    for (const terrain of kinds) {
      const view = { ...battle.view, setup: { ...battle.view.setup, terrain } };
      for (const lod of [0, 1, 2, 3, 4] as const) {
        draw.mockClear();
        renderer.render(view, true, lod);
        expect(draw).toHaveBeenCalledTimes(battle.store.units.length);
        expect(renderer.audit.liveSoldiers).toBe(renderer.audit.drawnSoldiers);
      }
    }
    expect(createElement).toHaveBeenCalledTimes(5);
    expect(JSON.stringify(battle.store.units)).toBe(before);
  });
});
