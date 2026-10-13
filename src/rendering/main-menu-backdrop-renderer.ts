import type { HeroBattleState, Side } from "../app/game-types";
import type { RenderFrame } from "./renderer";
import { getHero } from "../data/heroes";
import { presentationSettings } from "../data/presentation-settings";
import { unitVisuals } from "../data/unit-visuals";
import { HeroRenderer } from "./hero-renderer";
import { ProceduralUnitRenderer } from "./procedural-unit-renderer";

export class MainMenuBackdropRenderer {
  private readonly units = new ProceduralUnitRenderer();
  private readonly heroes = new HeroRenderer();
  private elapsed = 0;

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: RenderFrame,
    dt: number
  ): void {
    if (!frame.campaign.settings.reducedMotion) this.elapsed += dt;
    const compact = width < 768;
    const focusX = compact ? width * 0.5 : width * 0.72;
    const horizonY = height * (compact ? 0.3 : 0.27);
    this.drawBattlefield(ctx, width, height, focusX, horizonY);
    this.drawEnemyArmy(ctx, width, height, focusX, horizonY);
    this.drawPlayerArmy(ctx, width, height, focusX, compact);
    this.drawCommandHero(ctx, frame, focusX, height * (compact ? 0.62 : 0.66));
    this.drawStandards(ctx, width, height, focusX, compact);
    this.drawMarchDust(ctx, width, height, focusX, compact);
  }

  private drawBattlefield(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    focusX: number,
    horizonY: number
  ): void {
    const sky = safeGradient(ctx, 0, 0, 0, height);
    if (sky) {
      sky.addColorStop(0, "#16242a");
      sky.addColorStop(0.3, "#26332d");
      sky.addColorStop(1, "#111916");
      ctx.fillStyle = sky;
    } else ctx.fillStyle = "#17231f";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "rgba(190, 111, 73, 0.18)";
    ctx.fillRect(0, horizonY - 4, width, 8);
    ctx.fillStyle = "rgba(8, 13, 13, 0.42)";
    ctx.beginPath();
    ctx.moveTo(focusX - width * 0.055, horizonY);
    ctx.lineTo(focusX + width * 0.055, horizonY);
    ctx.lineTo(focusX + width * 0.31, height);
    ctx.lineTo(focusX - width * 0.31, height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(222, 218, 174, 0.08)";
    ctx.lineWidth = 1;
    for (let index = 0; index < 54; index += 1) {
      const x = ((index * 193) % Math.max(1, width));
      const y = horizonY + ((index * 89) % Math.max(1, height - horizonY));
      const lean = index % 2 === 0 ? 5 : -5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - 9 - index % 7);
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(240, 222, 159, 0.12)";
    for (let band = 0; band < 5; band += 1) {
      const y = horizonY + (height - horizonY) * (band + 1) / 6;
      const spread = (y - horizonY) * 0.54;
      ctx.beginPath();
      ctx.moveTo(focusX - spread, y);
      ctx.quadraticCurveTo(focusX, y - 8, focusX + spread, y);
      ctx.stroke();
    }
  }

  private drawEnemyArmy(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    focusX: number,
    horizonY: number
  ): void {
    const { enemyRows: rows, enemyColumns: columns } = presentationSettings.mainMenu;
    for (let row = 0; row < rows; row += 1) {
      const perspective = (row + 1) / rows;
      const y = horizonY + 18 + row * Math.max(10, height * 0.018);
      const spacing = Math.max(9, width * (0.009 + perspective * 0.002));
      const march = Math.sin(this.elapsed * 0.7 + row) * 2;
      for (let column = 0; column < columns; column += 1) {
        const x = focusX + (column - (columns - 1) / 2) * spacing;
        this.drawUnit(ctx, "enemy", (column + row) % 3, x, y + march, 0.72 + perspective * 0.16, column + row * columns);
      }
    }
  }

  private drawPlayerArmy(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    focusX: number,
    compact: boolean
  ): void {
    const { playerRows: rows, playerColumns: columns } = presentationSettings.mainMenu;
    const baseY = height * (compact ? 0.69 : 0.62);
    for (let row = 0; row < rows; row += 1) {
      const perspective = (row + 1) / rows;
      const y = baseY + row * Math.max(14, height * 0.026) - Math.sin(this.elapsed * 0.9 + row * 0.4) * 2.5;
      const spacing = Math.max(11, width * (0.011 + perspective * 0.003));
      for (let column = 0; column < columns; column += 1) {
        const x = focusX + (column - (columns - 1) / 2) * spacing;
        const troopIndex = row < 2 ? 1 : row >= rows - 2 ? 2 : 0;
        this.drawUnit(ctx, "player", troopIndex, x, y, 0.88 + perspective * 0.32, column + row * columns);
      }
    }
  }

  private drawUnit(
    ctx: CanvasRenderingContext2D,
    side: Side,
    visualIndex: number,
    x: number,
    y: number,
    scale: number,
    index: number
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    this.units.render(
      ctx,
      unitVisuals[visualIndex],
      0,
      0,
      side,
      "walk",
      1,
      (this.elapsed * 0.82 + index * 0.071) % 1,
      { quality: "medium", attackVariant: index % 3 }
    );
    ctx.restore();
  }

  private drawCommandHero(ctx: CanvasRenderingContext2D, frame: RenderFrame, x: number, y: number): void {
    const definition = getHero(frame.campaign.selectedHeroId ?? "warrior") ?? getHero("warrior");
    if (!definition) return;
    const bob = Math.sin(this.elapsed * 1.25) * 2;
    const hero: HeroBattleState = {
      heroId: definition.id,
      name: definition.name,
      roleType: definition.roleType,
      x,
      y: y + bob,
      previousX: x,
      previousY: y + bob,
      hp: definition.hp,
      maxHp: definition.hp,
      attack: definition.attack,
      defense: definition.defense,
      attackInterval: definition.attackInterval,
      attackRange: definition.range,
      moveSpeed: definition.moveSpeed,
      skillPowerMultiplier: 1,
      attackCooldown: 0,
      skillCooldownRemaining: 0,
      skillEffectRemaining: 0,
      targetGroupId: null,
      alive: true,
      downedAtTick: null,
      damageDealt: 0,
      damageTaken: 0,
      skillUses: 0,
      actionPhase: 0,
      actionStartTick: 0,
      actionImpactTick: 0,
      actionEndTick: 0,
      actionTargetGroupId: null,
      actionResolved: false,
      actionProjectileTriggered: false
    };
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(1.72, 1.72);
    hero.x = 0;
    hero.y = 0;
    hero.previousX = 0;
    hero.previousY = 0;
    this.heroes.render(ctx, hero, 1, { showHealthBar: false });
    ctx.restore();
  }

  private drawStandards(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    focusX: number,
    compact: boolean
  ): void {
    const y = height * (compact ? 0.61 : 0.58);
    const spacing = compact ? width * 0.2 : width * 0.16;
    for (const direction of [-1, 1]) {
      const x = focusX + spacing * direction;
      const wave = Math.sin(this.elapsed * 1.45 + direction) * 6;
      ctx.strokeStyle = "rgba(236, 224, 179, 0.84)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + 64);
      ctx.lineTo(x, y - 45);
      ctx.stroke();
      ctx.fillStyle = direction < 0 ? "rgba(76, 156, 192, 0.78)" : "rgba(214, 177, 73, 0.82)";
      ctx.beginPath();
      ctx.moveTo(x + 2, y - 42);
      ctx.quadraticCurveTo(x + 30 + wave, y - 35, x + 52, y - 19);
      ctx.lineTo(x + 2, y - 13);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawMarchDust(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    focusX: number,
    compact: boolean
  ): void {
    ctx.save();
    ctx.strokeStyle = "rgba(220, 205, 151, 0.16)";
    ctx.lineWidth = 2;
    const span = compact ? width * 0.72 : width * 0.48;
    for (let index = 0; index < 28; index += 1) {
      const phase = (this.elapsed * 0.12 + index * 0.173) % 1;
      const x = focusX - span / 2 + ((index * 71) % Math.max(1, span));
      const y = height * 0.67 + phase * height * 0.3;
      ctx.globalAlpha = (1 - phase) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x - 6, y + 3);
      ctx.lineTo(x + 8, y - 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function safeGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): CanvasGradient | null {
  const gradient = ctx.createLinearGradient?.(x0, y0, x1, y1);
  return gradient && typeof gradient.addColorStop === "function" ? gradient : null;
}
