import type { StageData } from "../app/game-types";
import { balance } from "../data/balance";
import { terrains } from "../data/terrains";

const TAU = Math.PI * 2;

export class TerrainBackdropCache {
  private readonly cache = new Map<string, HTMLCanvasElement>();

  draw(ctx: CanvasRenderingContext2D, stage: StageData): void {
    const cached = this.get(stage.terrainId);
    if (cached) {
      ctx.drawImage(cached, 0, 0, balance.battleWidth, balance.battleHeight);
      return;
    }
    drawTerrain(ctx, stage.terrainId);
  }

  clear(): void {
    this.cache.clear();
  }

  private get(terrainId: string): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const existing = this.cache.get(terrainId);
    if (existing) return existing;
    const canvas = document.createElement("canvas");
    canvas.width = balance.battleWidth;
    canvas.height = balance.battleHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawTerrain(ctx, terrainId);
    this.cache.set(terrainId, canvas);
    return canvas;
  }
}

function drawTerrain(ctx: CanvasRenderingContext2D, terrainId: string): void {
  const terrain = terrains.find(item => item.id === terrainId) ?? terrains[0];
  const gradient = safeGradient(ctx, 0, 0, 0, balance.battleHeight);
  if (gradient) {
    gradient.addColorStop(0, shade(terrain.color, -22));
    gradient.addColorStop(0.48, terrain.color);
    gradient.addColorStop(1, shade(terrain.color, -30));
    ctx.fillStyle = gradient;
  } else ctx.fillStyle = terrain.color;
  ctx.fillRect(0, 0, balance.battleWidth, balance.battleHeight);
  drawGroundNoise(ctx, terrainId);
  if (terrainId.includes("swamp")) drawSwamp(ctx);
  if (terrainId.includes("narrow") || terrainId.includes("Pass")) drawPass(ctx, terrainId.includes("swamp"));
  if (terrainId.includes("forest") || terrainId.includes("Forest")) drawForest(ctx);
  if (terrainId.includes("high")) drawHighlands(ctx);
  drawDeploymentZones(ctx);
}

function drawGroundNoise(ctx: CanvasRenderingContext2D, terrainId: string): void {
  let seed = hash(terrainId);
  for (let i = 0; i < 170; i += 1) {
    seed = next(seed);
    const x = (seed % 10000) / 10000 * balance.battleWidth;
    seed = next(seed);
    const y = (seed % 10000) / 10000 * balance.battleHeight;
    seed = next(seed);
    const radius = 4 + (seed % 22);
    ctx.fillStyle = i % 3 === 0 ? "rgba(233,225,174,0.035)" : "rgba(10,18,16,0.065)";
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 1.8, radius, seed % 7, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(232,224,185,0.055)";
  ctx.lineWidth = 2;
  for (let y = 130; y < balance.battleHeight; y += 180) {
    ctx.beginPath();
    ctx.moveTo(210, y);
    ctx.bezierCurveTo(430, y - 28, 770, y + 30, 990, y - 4);
    ctx.stroke();
  }
}

function drawSwamp(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "rgba(23,62,65,0.4)";
  for (const [x, y, rx, ry] of [[160, 620, 230, 120], [710, 740, 330, 145], [320, 930, 260, 130]] as const) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -0.16, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(130,190,166,0.16)";
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(188,205,144,0.22)";
  ctx.lineWidth = 3;
  for (let x = 90; x < 1150; x += 95) {
    ctx.beginPath();
    ctx.moveTo(x, 600 + (x % 130));
    ctx.lineTo(x + 8, 570 + (x % 130));
    ctx.moveTo(x + 3, 586 + (x % 130));
    ctx.lineTo(x - 9, 574 + (x % 130));
    ctx.stroke();
  }
}

function drawPass(ctx: CanvasRenderingContext2D, muddy: boolean): void {
  const rock = muddy ? "rgba(46,56,48,0.86)" : "rgba(63,65,56,0.88)";
  ctx.fillStyle = rock;
  ctx.beginPath();
  ctx.moveTo(0, 450);
  ctx.lineTo(360, 570);
  ctx.lineTo(390, 1040);
  ctx.lineTo(0, 1150);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(balance.battleWidth, 450);
  ctx.lineTo(840, 570);
  ctx.lineTo(810, 1040);
  ctx.lineTo(balance.battleWidth, 1150);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(239,224,178,0.14)";
  ctx.lineWidth = 8;
  ctx.strokeRect(392, 570, 416, 470);
}

function drawForest(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "rgba(11,30,25,0.34)";
  for (let side = 0; side < 2; side += 1) {
    for (let i = 0; i < 18; i += 1) {
      const x = side === 0 ? 45 + (i % 5) * 58 : 1155 - (i % 5) * 58;
      const y = 180 + Math.floor(i / 5) * 330 + (i % 3) * 45;
      ctx.beginPath();
      ctx.arc(x, y, 34 + (i % 4) * 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(62,92,59,0.4)";
      ctx.beginPath();
      ctx.arc(x - 8, y - 10, 22, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(11,30,25,0.34)";
    }
  }
}

function drawHighlands(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "rgba(157,145,103,0.18)";
  ctx.beginPath();
  ctx.ellipse(600, 520, 410, 180, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(240,221,164,0.18)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(600, 520, 330, 132, 0, 0, TAU);
  ctx.stroke();
}

function drawDeploymentZones(ctx: CanvasRenderingContext2D): void {
  const player = safeGradient(ctx, 0, 1180, 0, 1530);
  if (player) {
    player.addColorStop(0, "rgba(69,146,178,0)");
    player.addColorStop(1, "rgba(69,146,178,0.24)");
    ctx.fillStyle = player;
  } else ctx.fillStyle = "rgba(69,146,178,0.12)";
  ctx.fillRect(0, 1150, balance.battleWidth, 450);
  const enemy = safeGradient(ctx, 0, 0, 0, 390);
  if (enemy) {
    enemy.addColorStop(0, "rgba(175,68,58,0.25)");
    enemy.addColorStop(1, "rgba(175,68,58,0)");
    ctx.fillStyle = enemy;
  } else ctx.fillStyle = "rgba(175,68,58,0.12)";
  ctx.fillRect(0, 0, balance.battleWidth, 400);
}

function shade(hex: string, amount: number): string {
  const value = hex.replace("#", "");
  if (value.length !== 6) return hex;
  const r = clamp(parseInt(value.slice(0, 2), 16) + amount);
  const g = clamp(parseInt(value.slice(2, 4), 16) + amount);
  const b = clamp(parseInt(value.slice(4, 6), 16) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, value));
}

function hash(value: string): number {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
  return result >>> 0;
}

function next(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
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
