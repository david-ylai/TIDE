import type { HeroBattleState } from "../app/game-types";
import { getWeaponPose } from "../animation/weapon-pose-calculator";

const heroColors: Record<HeroBattleState["roleType"], string> = {
  melee: "#f2b84b",
  ranged: "#64c88f",
  mage: "#9c7cff"
};

export class HeroRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    hero: HeroBattleState,
    interpolation: number,
    options: { showHealthBar?: boolean } = {}
  ): void {
    if (!hero.alive) return;
    const x = hero.previousX + (hero.x - hero.previousX) * interpolation;
    const y = hero.previousY + (hero.y - hero.previousY) * interpolation;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.46, 1.46);
    const actionLift = hero.actionPhase > 0 ? -Math.sin(hero.actionPhase * Math.PI) * 0.8 : 0;
    ctx.translate(0, actionLift);
    const aura = hero.roleType === "melee" ? "rgba(244, 190, 74, 0.2)" : hero.roleType === "ranged" ? "rgba(92, 215, 151, 0.2)" : "rgba(177, 119, 255, 0.22)";
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 1, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 9, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = heroColors[hero.roleType];
    ctx.strokeStyle = "#fff6d8";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -12, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-7, -6, 14, 18);
    ctx.strokeRect(-7, -6, 14, 18);
    this.drawWeapon(ctx, hero.roleType, hero.actionPhase);
    if (options.showHealthBar !== false) {
      ctx.fillStyle = "rgba(18, 24, 28, 0.8)";
      ctx.fillRect(-18, -27, 36, 5);
      ctx.fillStyle = "#78df8b";
      ctx.fillRect(-18, -27, 36 * Math.max(0, hero.hp / hero.maxHp), 5);
    }
    ctx.restore();
  }

  private drawWeapon(ctx: CanvasRenderingContext2D, role: HeroBattleState["roleType"], phase: number): void {
    ctx.strokeStyle = "#f7f3e8";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (role === "melee") {
      const pose = getWeaponPose("sword", phase, 1, 0, "high");
      const scale = 1.45;
      ctx.moveTo(pose.weaponButtX * scale, pose.weaponButtY * scale);
      ctx.lineTo(pose.weaponTipX * scale, pose.weaponTipY * scale);
      if (pose.trailAlpha > 0) {
        ctx.stroke();
        ctx.save();
        ctx.globalAlpha = pose.trailAlpha * 0.8;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(pose.handX * scale, pose.handY * scale, 16, pose.trailStartAngle, pose.trailEndAngle);
        ctx.stroke();
        ctx.restore();
        return;
      }
    } else if (role === "ranged") {
      const pose = getWeaponPose("bow", phase, 1, 0, "high");
      const nockX = 8 - pose.bowDraw * 6;
      ctx.arc(10, -3, 9, -Math.PI / 2, Math.PI / 2);
      ctx.moveTo(10, -12);
      ctx.lineTo(nockX, -3);
      ctx.lineTo(10, 6);
      if (pose.arrowNocked) {
        ctx.moveTo(nockX, -3);
        ctx.lineTo(10, -18);
      }
    } else {
      ctx.moveTo(10, 8);
      ctx.lineTo(10, -17);
      ctx.arc(10, -20, 3, 0, Math.PI * 2);
      if (phase > 0.35 && phase < 0.75) {
        ctx.moveTo(5, -20);
        ctx.arc(10, -20, 6 + Math.sin(phase * Math.PI) * 3, Math.PI, Math.PI * 2);
      }
    }
    ctx.stroke();
  }
}
