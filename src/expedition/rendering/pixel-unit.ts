import type { Side } from "../../app/game-types";
import type {
  UnitAnimationState,
  UnitLod,
  UnitVisualDefinition,
} from "../../rendering/unit-visual-definition";

/** Original, cached pixel silhouettes. Asset dimensions never enter the simulation. */
export function drawPixelUnit(
  ctx: CanvasRenderingContext2D,
  visual: UnitVisualDefinition,
  side: Side,
  state: UnitAnimationState,
  lod: UnitLod,
  phase: number,
  heading: number,
  tier = 3,
  leader = false,
): void {
  const p = visual.palettes[side];
  const cavalry = visual.silhouette === "cavalry";
  const archer = visual.silhouette === "archer";
  const mage = visual.silhouette === "mage";
  const spear = visual.silhouette === "phalanx";
  const flash = state === "hit";
  const ink = "#263c45",
    skin = "#ffe2bb",
    steel = "#829ba8";
  const uniform = archer
    ? side === "player"
      ? "#467e57"
      : "#955246"
    : spear
      ? side === "player"
        ? "#416b99"
        : "#974a64"
      : cavalry
        ? side === "player"
          ? "#a7683b"
          : "#78476e"
        : side === "player"
          ? "#3b8b99"
          : "#a24d3e";
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = flash ? p.hit : color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const stride = state === "walk" ? (phase < 0.5 ? -1 : 1) : 0;
  const swing = state === "attack" ? Math.sin(phase * Math.PI) : 0;
  ctx.save();
  ctx.translate(32, 32);
  if (state === "death") {
    ctx.rotate((Math.PI / 2) * Math.min(1, phase / 0.8));
    ctx.globalAlpha = 0.78;
  }
  if (lod < 3 && state !== "death") {
    ctx.fillStyle = "#23473855";
    ctx.fillRect(-6, 8, cavalry ? 17 : 12, 3);
  }
  if (cavalry) {
    rect(-8, 1, 15, 7, ink);
    rect(-7, 1, 13, 5, "#d6b888");
    rect(4, -4, 5, 9, "#b9966a");
    rect(5, -5, 5, 5, "#ecd4a4");
    rect(8, -3, 2, 2, ink);
    rect(-7, 7 + stride, 3, 4, ink);
    rect(4, 7 - stride, 3, 4, ink);
    rect(-10, 2, 3, 5, "#785b43");
  } else {
    rect(-4, 5 + stride, 3, 4, ink);
    rect(1, 5 - stride, 3, 4, ink);
  }
  const rise = cavalry ? -4 : 0;
  rect(-5, -3 + rise, 10, 9, ink);
  rect(-4, -3 + rise, 8, 7, tier === 1 ? "#98825b" : uniform);
  if (lod < 2) rect(-3, -2 + rise, 3, 5, p.shield);
  rect(-4, 4 + rise, 8, 2, p.trim);
  rect(-4, -9 + rise, 8, 8, ink);
  rect(-3, -8 + rise, 6, 6, skin);
  if (tier === 1 && !mage) {
    rect(-4, -10 + rise, 8, 2, "#816d43");
    rect(-6, -8 + rise, 12, 2, "#d7c18a");
  } else if (tier === 2 && !mage) {
    rect(-4, -11 + rise, 8, 4, uniform);
    rect(3, -9 + rise, 3, 5, p.trim);
  } else {
    rect(-4, -10 + rise, 8, 3, mage ? p.body : steel);
    rect(-5, -7 + rise, 2, 5, mage ? p.body : "#9fb6c0");
    rect(3, -7 + rise, 2, 5, mage ? p.body : "#9fb6c0");
    if (!mage) {
      rect(-4, -3 + rise, 8, 5, uniform);
      rect(-2, -2 + rise, 4, 3, steel);
      rect(-6, -3 + rise, 2, 3, "#9fb6c0");
      rect(4, -3 + rise, 2, 3, "#9fb6c0");
    }
  }
  if (lod < 3) {
    rect(-2, -5 + rise, 1, 1, ink);
    rect(1, -5 + rise, 1, 1, ink);
  }
  if (!archer && !mage && tier === 3) rect(-1, -13 + rise, 3, 4, p.body);
  if (archer) {
    rect(-6, -4 + rise, 3, 8, "#775c3e");
    rect(-6, -7 + rise, 1, 4, steel);
    if (tier === 3) rect(-4, -8 + rise, 1, 5, steel);
  }
  if (cavalry && tier >= 2) {
    rect(-5, 2, 9, 4, p.body);
    if (tier === 3) {
      rect(4, -2, 4, 6, steel);
      rect(-6, 2, 4, 4, steel);
    }
  }
  if (mage) {
    rect(-2, -14, 4, 4, p.body);
    rect(-5, -11, 10, 2, p.body);
  }
  ctx.save();
  ctx.rotate(heading);
  if (archer) {
    ctx.translate(-swing * 2, 0);
    rect(5, -6, 2, 11, "#8d5c3b");
    rect(3, -8, 2, 3, p.weapon);
    rect(3, 5, 2, 3, p.weapon);
    if (lod < 3) rect(3 - swing * 2, -5, 1, 10, "#fff3cf");
    if (state === "attack" && phase < 0.75) rect(2, -12, 1, 13, steel);
  } else if (mage) {
    rect(7, -10, 2, 19, "#bb925b");
    rect(5, -13, 6, 5, "#c0ecff");
    if (state === "attack") rect(4, -15 - swing * 3, 8, 2, "#fff9e0");
  } else if (spear) {
    rect(7, -17 - swing * 6, 2, 27, "#ae8751");
    rect(6, -21 - swing * 6, 4, 5, steel);
  } else {
    ctx.translate(5, -1);
    ctx.rotate(state === "attack" ? -0.8 + phase * 2 : 0.3);
    rect(-1, -12 - swing * 4, 3, 12, steel);
    rect(-3, 0, 7, 2, "#ffd45b");
    rect(0, 2, 2, 4, "#795640");
    if (state === "attack" && phase > 0.35 && phase < 0.8 && lod < 2)
      rect(-3, -15, 7, 2, "#ffffff");
  }
  ctx.restore();
  if (!archer && !mage) {
    rect(-8, -1, 6, 9, ink);
    rect(-7, -1, 4, 7, tier === 1 ? "#ad8650" : uniform);
    if (lod < 2) {
      rect(-6, 0, 1, 5, steel);
      rect(-7, 2, 4, 1, steel);
    }
  }
  if (leader) {
    // A small standard remains readable even at low LOD, without changing radius.
    rect(-11, -19 + rise, 1, 23, ink);
    rect(-10, -19 + rise, 7, 5, side === "player" ? "#e3b54b" : "#d47552");
    if (tier >= 2) rect(-1, -13 + rise, 2, 4, "#e3b54b");
    if (tier === 3) rect(-4, -12 + rise, 7, 2, "#d29e3d");
  }
  ctx.restore();
}
