import type { ArmyGroup, BattleState } from "../app/game-types";
import { balance } from "../data/balance";

const TAU = Math.PI * 2;

export class BattleAtmosphereRenderer {
  renderUnderlay(ctx: CanvasRenderingContext2D, battle: BattleState, effectsEnabled: boolean): void {
    const phase = battle.presentation?.phase;
    const battlelineY = battle.presentation?.battlelineY ?? balance.battleHeight / 2;
    if (phase === "CLASH" || phase === "PRESSURE" || phase === "ROUT") {
      this.drawBattlefrontTrace(ctx, battlelineY, battle.elapsedTime);
      if (effectsEnabled) this.drawBattleDust(ctx, battlelineY, battle.elapsedTime, phase === "PRESSURE" ? 22 : 14);
    }
    if (phase === "ADVANCE" && effectsEnabled) this.drawMarchTrails(ctx, battle.playerGroups, battle.elapsedTime);
    if (battle.battleStatistics.rangedDamage > 0) {
      this.drawEmbeddedArrows(ctx, battlelineY, battle.battleStatistics.rangedDamage);
    }
  }

  renderOverlay(ctx: CanvasRenderingContext2D, battle: BattleState): void {
    const groups = battle.playerGroups.filter(group => group.aliveCount > 0);
    if (groups.length === 0) return;
    const center = weightedCenter(groups);
    const formationId = groups[0]?.formationId ?? "standard";
    this.drawCommandStandard(ctx, center.x, center.y + 32, formationId, battle.elapsedTime);
  }

  private drawBattlefrontTrace(ctx: CanvasRenderingContext2D, y: number, time: number): void {
    ctx.save();
    ctx.strokeStyle = "rgba(245, 229, 175, 0.16)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 16]);
    ctx.lineDashOffset = -time * 10;
    ctx.beginPath();
    ctx.moveTo(360, y);
    ctx.quadraticCurveTo(600, y - 16, 840, y + 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawBattleDust(ctx: CanvasRenderingContext2D, y: number, time: number, count: number): void {
    ctx.save();
    ctx.strokeStyle = "rgba(224, 210, 167, 0.18)";
    ctx.lineWidth = 2;
    for (let index = 0; index < count; index += 1) {
      const phase = (time * 0.22 + index * 0.137) % 1;
      const x = 380 + ((index * 83) % 440);
      const offsetY = ((index * 47) % 90) - 45;
      ctx.globalAlpha = (1 - phase) * 0.5;
      ctx.beginPath();
      ctx.moveTo(x - 7 - phase * 12, y + offsetY + phase * 18);
      ctx.lineTo(x + 8 + phase * 9, y + offsetY - phase * 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMarchTrails(ctx: CanvasRenderingContext2D, groups: ArmyGroup[], time: number): void {
    ctx.save();
    ctx.strokeStyle = "rgba(153, 208, 221, 0.12)";
    ctx.lineWidth = 2;
    for (const group of groups) {
      if (group.aliveCount <= 0) continue;
      const width = Math.min(180, 54 + Math.sqrt(group.aliveCount) * 8);
      for (let index = 0; index < 4; index += 1) {
        const x = group.centerX - width / 2 + width * (index + 0.5) / 4;
        const pulse = (time * 0.34 + index * 0.21) % 1;
        ctx.globalAlpha = (1 - pulse) * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, group.centerY + 38 + pulse * 42);
        ctx.lineTo(x, group.centerY + 58 + pulse * 55);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawEmbeddedArrows(ctx: CanvasRenderingContext2D, y: number, rangedDamage: number): void {
    const count = Math.min(24, 4 + Math.floor(rangedDamage / 140));
    ctx.save();
    ctx.strokeStyle = "rgba(238, 224, 176, 0.32)";
    ctx.lineWidth = 1.4;
    for (let index = 0; index < count; index += 1) {
      const x = 340 + ((index * 109) % 520);
      const offsetY = ((index * 61) % 180) - 90;
      const lean = index % 2 === 0 ? 7 : -7;
      ctx.beginPath();
      ctx.moveTo(x, y + offsetY);
      ctx.lineTo(x + lean, y + offsetY - 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCommandStandard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    formationId: string,
    time: number
  ): void {
    const wave = Math.sin(time * 2.1) * 4;
    ctx.save();
    ctx.strokeStyle = "rgba(236, 234, 203, 0.78)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y - 76);
    ctx.stroke();
    ctx.fillStyle = formationId === "shieldwall"
      ? "rgba(91, 157, 190, 0.82)"
      : formationId === "protect"
        ? "rgba(91, 176, 126, 0.82)"
        : "rgba(213, 173, 67, 0.84)";
    ctx.beginPath();
    ctx.moveTo(x + 2, y - 73);
    ctx.quadraticCurveTo(x + 29 + wave, y - 67, x + 46, y - 53);
    ctx.lineTo(x + 2, y - 43);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255, 247, 208, 0.82)";
    const dots = formationId === "shieldwall" ? 4 : formationId === "protect" ? 3 : 5;
    for (let index = 0; index < dots; index += 1) {
      const angle = index * TAU / dots;
      ctx.beginPath();
      ctx.arc(x + 23 + Math.cos(angle) * 8, y - 58 + Math.sin(angle) * 4, 1.8, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

function weightedCenter(groups: ArmyGroup[]): { x: number; y: number } {
  const total = groups.reduce((sum, group) => sum + group.aliveCount, 0) || 1;
  return {
    x: groups.reduce((sum, group) => sum + group.centerX * group.aliveCount, 0) / total,
    y: groups.reduce((sum, group) => sum + group.centerY * group.aliveCount, 0) / total
  };
}
