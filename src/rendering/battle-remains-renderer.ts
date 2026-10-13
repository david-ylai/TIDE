import type { Side } from "../app/game-types";
import type { UnitLod, UnitVisualDefinition } from "./unit-visual-definition";

export class BattleRemainsRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    visual: UnitVisualDefinition,
    x: number,
    y: number,
    side: Side,
    lod: UnitLod,
    soldierId: number
  ): void {
    const definition = visual.lods[lod].procedural;
    const palette = visual.palettes[side];
    const direction = side === "player" ? -1 : 1;
    const angle = direction * (1.18 + (soldierId % 7) * 0.035);
    const offsetX = ((soldierId * 17) % 7) - 3;
    const offsetY = ((soldierId * 29) % 5) - 2;

    ctx.save();
    ctx.translate(x + offsetX, y + offsetY);
    ctx.globalAlpha = side === "player" ? 0.46 : 0.34;
    ctx.rotate(angle);
    ctx.scale(definition.scale, definition.scale);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1, definition.lineWidth * 0.88);

    ctx.fillStyle = palette.body;
    ctx.strokeStyle = palette.trim;
    if (lod <= 2) {
      ctx.beginPath();
      ctx.ellipse(0, -1, 3.2, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -8.2, lod === 0 ? 2.7 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-1.8, -6, 3.6, 9);
    }

    ctx.strokeStyle = palette.weapon;
    ctx.beginPath();
    if (visual.silhouette === "archer") {
      ctx.arc(5, -1, lod <= 2 ? 5.4 : 3.8, -Math.PI / 2, Math.PI / 2);
    } else {
      const length = visual.silhouette === "phalanx" ? 15 : 10;
      ctx.moveTo(4, 4);
      ctx.lineTo(4, 4 - length);
    }
    ctx.stroke();
    if (visual.silhouette === "phalanx") {
      ctx.fillStyle = palette.shield;
      ctx.fillRect(-6.5, -4.5, lod <= 2 ? 4.5 : 3.2, lod <= 2 ? 8 : 6);
    }
    ctx.restore();

    if (side === "player") this.drawWoundedMarker(ctx, x + offsetX + 6, y + offsetY - 5, lod);
  }

  private drawWoundedMarker(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    lod: UnitLod
  ): void {
    const size = lod <= 1 ? 3.6 : lod === 2 ? 3 : 2.4;
    ctx.save();
    ctx.globalAlpha = 0.48;
    ctx.strokeStyle = "#edf3ef";
    ctx.lineWidth = lod <= 1 ? 1.35 : 1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - size, y);
    ctx.lineTo(x + size, y);
    ctx.moveTo(x, y - size);
    ctx.lineTo(x, y + size);
    ctx.stroke();
    ctx.restore();
  }
}
