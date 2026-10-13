import { describe, expect, it } from "vitest";
import { unitVisuals } from "../src/data/unit-visuals";
import { SpriteAtlas } from "../src/rendering/sprite-atlas";
import { SpriteUnitRenderer } from "../src/rendering/sprite-unit-renderer";
import type { SpriteAnimationDefinition, UnitAnimationState, UnitVisualDefinition } from "../src/rendering/unit-visual-definition";

describe("SpriteAtlas", () => {
  it("does not require formal assets for the procedural build", async () => {
    const atlas = new SpriteAtlas(unitVisuals);
    await expect(atlas.loadAll()).resolves.toEqual({ total: 0, loaded: 0, failed: 0 });
  });

  it("marks a failed PNG and leaves the renderer free to use fallback visuals", async () => {
    const visual = structuredClone(unitVisuals[0]) as UnitVisualDefinition;
    visual.lods[0].sprite.player = {
      kind: "png",
      src: "/assets/missing-swordsman.png",
      frameWidth: 32,
      frameHeight: 32,
      anchorX: 0.5,
      anchorY: 0.9,
      animations: animations()
    };
    const errors: string[] = [];
    const atlas = new SpriteAtlas([visual], () => new FailingImage() as unknown as HTMLImageElement, message => errors.push(message));
    await expect(atlas.loadAll()).resolves.toEqual({ total: 1, loaded: 0, failed: 1 });
    expect(atlas.getSprite("swordsman", 0, "player")).toBeNull();
    expect(errors[0]).toContain("已改用程式化圖形");
  });

  it("draws the configured sprite-sheet frame with its anchor", async () => {
    const visual = structuredClone(unitVisuals[0]) as UnitVisualDefinition;
    const spriteAnimations = animations();
    spriteAnimations.attack = { row: 2, startFrame: 1, frameCount: 4, fps: 8, loop: true };
    visual.lods[0].sprite.player = {
      kind: "sprite-sheet",
      src: "/assets/swordsman-sheet.png",
      frameWidth: 32,
      frameHeight: 48,
      anchorX: 0.5,
      anchorY: 0.9,
      animations: spriteAnimations
    };
    const atlas = new SpriteAtlas([visual], () => new LoadedImage() as unknown as HTMLImageElement);
    await expect(atlas.loadAll()).resolves.toEqual({ total: 1, loaded: 1, failed: 0 });
    const drawCalls: unknown[][] = [];
    const context = { drawImage: (...args: unknown[]) => drawCalls.push(args) } as unknown as CanvasRenderingContext2D;
    const rendered = new SpriteUnitRenderer(atlas).render(context, visual, 100, 200, "player", "attack", 0, 0.25);
    expect(rendered).toBe(true);
    expect(drawCalls).toHaveLength(1);
    expect(drawCalls[0][1]).toBe(96);
    expect(drawCalls[0][2]).toBe(96);
    expect(drawCalls[0][5]).toBe(84);
    expect(drawCalls[0][6]).toBeCloseTo(156.8);
  });
});

class FailingImage {
  decoding = "async";
  naturalWidth = 0;
  naturalHeight = 0;
  onload: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  protected value = "";

  set src(value: string) {
    this.value = value;
    queueMicrotask(() => this.onerror?.(new Event("error")));
  }

  get src(): string {
    return this.value;
  }
}

class LoadedImage extends FailingImage {
  override naturalWidth = 160;
  override naturalHeight = 240;

  override set src(value: string) {
    this.value = value;
    queueMicrotask(() => this.onload?.());
  }
}

function animations(): Record<UnitAnimationState, SpriteAnimationDefinition> {
  const frame: SpriteAnimationDefinition = { row: 0, startFrame: 0, frameCount: 1, fps: 1, loop: true };
  return { idle: frame, walk: frame, attack: frame, hit: frame, death: { ...frame, loop: false } };
}
