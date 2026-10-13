import type { Side } from "../app/game-types";
import type { AnimationQuality, AttackType } from "../animation/animation-types";
import { getWeaponPose, type WeaponPose } from "../animation/weapon-pose-calculator";
import { qualitySettings } from "../data/quality-settings";
import type {
  UnitAnimationState,
  UnitLod,
  UnitPalette,
  UnitSilhouette,
  UnitVisualDefinition
} from "./unit-visual-definition";

const TAU = Math.PI * 2;

export interface ProceduralRenderOptions {
  attackType?: AttackType;
  attackVariant?: number;
  facingAngle?: number;
  quality?: AnimationQuality;
}

export class ProceduralUnitRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    visual: UnitVisualDefinition,
    x: number,
    y: number,
    side: Side,
    state: UnitAnimationState,
    lod: UnitLod,
    animationPhase: number,
    options: ProceduralRenderOptions = {}
  ): void {
    const lodDefinition = visual.lods[lod].procedural;
    const palette = visual.palettes[side];
    const quality = options.quality ?? "medium";
    const attackType = options.attackType ?? attackTypeForSilhouette(visual.silhouette);
    const actionPhase = clamp01(animationPhase);
    const locomotionPhase = ((animationPhase % 1) + 1) % 1;
    const motion = Math.sin(locomotionPhase * TAU);
    const bob = state === "walk" ? motion * 1.1 : state === "idle" ? motion * 0.22 : 0;
    const pose = getWeaponPose(
      attackType,
      state === "attack" ? actionPhase : 0,
      options.attackVariant ?? 0,
      lod,
      quality
    );
    const hitLean = state === "hit" ? Math.sin(actionPhase * Math.PI) * 2.6 : 0;
    const alpha = state === "death" ? Math.max(0.1, 1 - actionPhase) : 1;

    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.rotate(options.facingAngle ?? (side === "enemy" ? Math.PI : 0));
    if (state === "death") ctx.rotate(actionPhase * 1.28 * (side === "enemy" ? -1 : 1));
    ctx.scale(lodDefinition.scale, lodDefinition.scale);
    ctx.lineWidth = lodDefinition.lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (lodDefinition.showShadow && lod <= qualitySettings[quality].shadowMaxLod && state !== "death") {
      this.drawShadow(ctx);
    }
    ctx.translate(hitLean + pose.bodyLean * 4, bob + pose.bodyLift);
    if (visual.silhouette === "cavalry") this.drawMount(ctx, palette, state === "walk" ? motion : 0, lod);
    if (state === "attack" && pose.trailAlpha > 0 && lod <= qualitySettings[quality].weaponTrailMaxLod) {
      this.drawWeaponTrail(ctx, attackType, palette, pose, lod);
    }
    if (lod <= 1) this.drawDetailed(ctx, visual.silhouette, palette, state, motion, pose, lod === 0);
    else if (lod === 2) this.drawMicro(ctx, visual.silhouette, palette, state, pose);
    else if (lod === 3) this.drawMinimal(ctx, visual.silhouette, palette, state, pose);
    else this.drawPixel(ctx, visual.silhouette, palette, state, pose);
    ctx.restore();
  }

  private drawShadow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.beginPath();
    ctx.ellipse(0, 5, 5.4, 2.1, 0, 0, TAU);
    ctx.fill();
  }

  private drawMount(ctx: CanvasRenderingContext2D, palette: UnitPalette, motion: number, lod: UnitLod): void {
    ctx.fillStyle = palette.trim;
    ctx.beginPath(); ctx.ellipse(0, 3, lod < 2 ? 5 : 3, lod < 2 ? 11 : 7, 0, 0, TAU); ctx.fill();
    ctx.fillRect(1, -13, 4, 6);
    ctx.strokeStyle = palette.weapon;
    ctx.beginPath();
    ctx.moveTo(-3, 0); ctx.lineTo(-7, -3 + motion * 3);
    ctx.moveTo(3, 0); ctx.lineTo(7, -3 - motion * 3);
    ctx.moveTo(-3, 8); ctx.lineTo(-7, 12 - motion * 3);
    ctx.moveTo(3, 8); ctx.lineTo(7, 12 + motion * 3); ctx.stroke();
  }

  private drawDetailed(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    state: UnitAnimationState,
    motion: number,
    pose: WeaponPose,
    full: boolean
  ): void {
    const bodyColor = state === "hit" ? palette.hit : palette.body;
    const headRadius = full ? 3 : 2.6;
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(0, -8.5, headRadius, 0, TAU);
    ctx.fill();
    ctx.fillRect(full ? -3 : -2.6, -5.5, full ? 6 : 5.2, full ? 8 : 7.5);

    ctx.strokeStyle = palette.trim;
    ctx.beginPath();
    ctx.moveTo(-1.5, 2);
    ctx.lineTo(-2.5 - motion, 7);
    ctx.moveTo(1.5, 2);
    ctx.lineTo(2.5 + motion, 7);
    ctx.moveTo(-2.3, -3);
    ctx.lineTo(-4.5 - motion * 0.35, 0.5);
    ctx.moveTo(2.4, -3);
    ctx.lineTo(pose.handX, pose.handY);
    ctx.stroke();
    this.drawWeapon(ctx, silhouette, palette, pose, full);
  }

  private drawMicro(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    state: UnitAnimationState,
    pose: WeaponPose
  ): void {
    ctx.fillStyle = state === "hit" ? palette.hit : palette.body;
    ctx.beginPath();
    ctx.arc(0, -5.7, 2, 0, TAU);
    ctx.fill();
    ctx.fillRect(-2, -3.7, 4, 6);
    this.drawCompactWeapon(ctx, silhouette, palette, pose, 0.78);
  }

  private drawMinimal(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    state: UnitAnimationState,
    pose: WeaponPose
  ): void {
    ctx.fillStyle = state === "hit" ? palette.hit : palette.body;
    ctx.beginPath();
    ctx.arc(0, -4.5, 1.6, 0, TAU);
    ctx.fill();
    ctx.fillRect(-1.5, -2.8, 3, 5);
    this.drawCompactWeapon(ctx, silhouette, palette, pose, 0.62);
  }

  private drawPixel(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    state: UnitAnimationState,
    pose: WeaponPose
  ): void {
    ctx.fillStyle = state === "hit" ? palette.hit : palette.body;
    ctx.fillRect(-1, -4, 2, 2);
    ctx.fillRect(-1.5, -2, 3, 4);
    this.drawCompactWeapon(ctx, silhouette, palette, pose, 0.45);
  }

  private drawWeapon(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    pose: WeaponPose,
    detailed: boolean
  ): void {
    if (silhouette === "mage") { this.drawStaff(ctx, palette, pose, 1); return; }
    if (silhouette === "phalanx" || silhouette === "infantry") this.drawShield(ctx, palette, detailed);
    if (silhouette === "archer") {
      this.drawBow(ctx, palette, pose, detailed);
      return;
    }
    ctx.strokeStyle = palette.weapon;
    ctx.beginPath();
    ctx.moveTo(pose.weaponButtX, pose.weaponButtY);
    ctx.lineTo(pose.weaponTipX, pose.weaponTipY);
    ctx.stroke();
    if (silhouette === "swordsman" && detailed) {
      const dx = pose.weaponTipX - pose.weaponButtX;
      const dy = pose.weaponTipY - pose.weaponButtY;
      const length = Math.hypot(dx, dy) || 1;
      const guardX = pose.weaponButtX + dx * 0.27;
      const guardY = pose.weaponButtY + dy * 0.27;
      ctx.beginPath();
      ctx.moveTo(guardX - dy / length * 2, guardY + dx / length * 2);
      ctx.lineTo(guardX + dy / length * 2, guardY - dx / length * 2);
      ctx.stroke();
    }
    if (silhouette === "phalanx" && detailed) this.drawSpearHead(ctx, palette, pose);
  }

  private drawCompactWeapon(
    ctx: CanvasRenderingContext2D,
    silhouette: UnitSilhouette,
    palette: UnitPalette,
    pose: WeaponPose,
    scale: number
  ): void {
    if (silhouette === "mage") { this.drawStaff(ctx, palette, pose, scale); return; }
    if (silhouette === "phalanx" || silhouette === "infantry") {
      ctx.fillStyle = palette.shield;
      ctx.fillRect(-4.5 * scale, -3.5 * scale, 2.5 * scale, 6 * scale);
    }
    if (silhouette === "archer") {
      const x = pose.handX * scale;
      ctx.strokeStyle = palette.weapon;
      ctx.beginPath();
      ctx.arc(x, -2 * scale, 3.6 * scale, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      if (pose.arrowNocked) {
        ctx.beginPath();
        ctx.moveTo(x - pose.bowDraw * 2.5 * scale, -2 * scale);
        ctx.lineTo(x, -9 * scale);
        ctx.stroke();
      }
      return;
    }
    ctx.strokeStyle = palette.weapon;
    ctx.beginPath();
    ctx.moveTo(pose.weaponButtX * scale, pose.weaponButtY * scale);
    ctx.lineTo(pose.weaponTipX * scale, pose.weaponTipY * scale);
    ctx.stroke();
  }

  private drawShield(ctx: CanvasRenderingContext2D, palette: UnitPalette, detailed: boolean): void {
    ctx.fillStyle = palette.shield;
    ctx.strokeStyle = palette.trim;
    ctx.beginPath();
    ctx.moveTo(-7, -5.2);
    ctx.lineTo(-2.5, -4.2);
    ctx.lineTo(-2.5, 2.5);
    ctx.lineTo(-4.8, 4.1);
    ctx.lineTo(-7, 2.5);
    ctx.closePath();
    ctx.fill();
    if (detailed) ctx.stroke();
  }

  private drawStaff(ctx: CanvasRenderingContext2D, palette: UnitPalette, pose: WeaponPose, scale: number): void {
    ctx.strokeStyle = palette.weapon; ctx.beginPath();
    ctx.moveTo(5 * scale, 5 * scale); ctx.lineTo(5 * scale + pose.bodyLean, -13 * scale); ctx.stroke();
    ctx.fillStyle = palette.shield; ctx.beginPath(); ctx.arc(5 * scale + pose.bodyLean, -14 * scale, 2.5 * scale, 0, TAU); ctx.fill();
  }

  private drawBow(ctx: CanvasRenderingContext2D, palette: UnitPalette, pose: WeaponPose, detailed: boolean): void {
    const topX = pose.weaponTipX;
    const topY = pose.weaponTipY;
    const bottomX = pose.weaponButtX;
    const bottomY = pose.weaponButtY;
    const middleX = pose.handX + 4.5;
    const middleY = (topY + bottomY) / 2;
    const stringX = pose.handX - pose.bowDraw * 4.2;
    ctx.strokeStyle = palette.weapon;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(middleX, middleY, bottomX, bottomY);
    ctx.moveTo(topX, topY);
    ctx.lineTo(stringX, middleY);
    ctx.lineTo(bottomX, bottomY);
    ctx.stroke();
    if (!pose.arrowNocked) return;
    ctx.strokeStyle = detailed ? "#fff3bd" : palette.weapon;
    ctx.beginPath();
    ctx.moveTo(stringX, middleY);
    ctx.lineTo(pose.handX, middleY - 10.5);
    ctx.stroke();
  }

  private drawSpearHead(ctx: CanvasRenderingContext2D, palette: UnitPalette, pose: WeaponPose): void {
    const dx = pose.weaponTipX - pose.weaponButtX;
    const dy = pose.weaponTipY - pose.weaponButtY;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    ctx.fillStyle = palette.weapon;
    ctx.beginPath();
    ctx.moveTo(pose.weaponTipX, pose.weaponTipY);
    ctx.lineTo(pose.weaponTipX - dx / length * 3 + nx * 1.4, pose.weaponTipY - dy / length * 3 + ny * 1.4);
    ctx.lineTo(pose.weaponTipX - dx / length * 3 - nx * 1.4, pose.weaponTipY - dy / length * 3 - ny * 1.4);
    ctx.closePath();
    ctx.fill();
  }

  private drawWeaponTrail(
    ctx: CanvasRenderingContext2D,
    type: AttackType,
    palette: UnitPalette,
    pose: WeaponPose,
    lod: UnitLod
  ): void {
    ctx.save();
    ctx.globalAlpha *= pose.trailAlpha * (lod === 0 ? 0.8 : lod === 1 ? 0.5 : 0.28);
    ctx.strokeStyle = type === "sword" ? "#ffffff" : palette.weapon;
    ctx.lineWidth += lod === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    if (type === "sword") {
      ctx.arc(pose.handX, pose.handY, 10.5, pose.trailStartAngle, pose.trailEndAngle);
    } else if (type === "spear") {
      ctx.moveTo(pose.weaponTipX, pose.weaponTipY + 6);
      ctx.lineTo(pose.weaponTipX, pose.weaponTipY);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function attackTypeForSilhouette(silhouette: UnitSilhouette): AttackType {
  if (silhouette === "phalanx") return "spear";
  if (silhouette === "archer") return "bow";
  return "sword";
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
