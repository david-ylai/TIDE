import type { Side } from "../app/game-types";
import type { UnitAnimationState, UnitLod, UnitVisualDefinition } from "./unit-visual-definition";
import type { SpriteAtlas } from "./sprite-atlas";

export class SpriteUnitRenderer {
  constructor(private readonly atlas: SpriteAtlas) {}

  render(
    ctx: CanvasRenderingContext2D,
    visual: UnitVisualDefinition,
    x: number,
    y: number,
    side: Side,
    state: UnitAnimationState,
    lod: UnitLod,
    animationTimeSeconds: number,
    facingAngle = side === "enemy" ? Math.PI : 0
  ): boolean {
    const sprite = this.atlas.getSprite(visual.troopTypeId, lod, side);
    if (!sprite) return false;
    const animation = sprite.asset.animations[state] ?? sprite.asset.animations.idle;
    const frameNumber = Math.floor(Math.max(0, animationTimeSeconds) * animation.fps);
    const frameOffset = animation.loop ? frameNumber % animation.frameCount : Math.min(animation.frameCount - 1, frameNumber);
    const sourceX = (animation.startFrame + frameOffset) * sprite.asset.frameWidth;
    const sourceY = animation.row * sprite.asset.frameHeight;
    const scale = visual.lods[lod].procedural.scale;
    const width = visual.displayWidth ?? sprite.asset.frameWidth * scale;
    const height = visual.displayHeight ?? sprite.asset.frameHeight * scale;

    const canTransform = typeof ctx.save === "function" &&
      typeof ctx.restore === "function" &&
      typeof ctx.translate === "function" &&
      typeof ctx.rotate === "function";
    if (canTransform) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(facingAngle);
    }
    try { ctx.drawImage(
      sprite.image,
      sourceX,
      sourceY,
      sprite.asset.frameWidth,
      sprite.asset.frameHeight,
      (canTransform ? 0 : x) - width * sprite.asset.anchorX,
      (canTransform ? 0 : y) - height * sprite.asset.anchorY,
      width,
      height
    ); } catch { return false; }
    finally { if (canTransform) ctx.restore(); }
    return true;
  }
}
