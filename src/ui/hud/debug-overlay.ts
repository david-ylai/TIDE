import type { BattleState } from "../../app/game-types";
import type { RendererPerformanceSnapshot } from "../../rendering/renderer";

export function renderDebugOverlay(
  battle: BattleState | null,
  performance: RendererPerformanceSnapshot,
  auditMessage: string
): string {
  return `
    <aside class="debug-overlay" data-debug-overlay>
      <header><b>V2 審核模式</b><span>${auditMessage}</span></header>
      <div class="debug-metrics">
        <span>FPS <b data-debug="fps">${performance.fps.toFixed(0)}</b></span>
        <span>AVG <b data-debug="avg">${performance.averageFps.toFixed(0)}</b></span>
        <span>MIN <b data-debug="min">${performance.minFps.toFixed(0)}</b></span>
        <span>Render <b data-debug="render">${performance.renderMs.toFixed(2)}ms</b></span>
        <span>Anim <b data-debug="animation">${performance.animationUpdateMs.toFixed(2)}ms</b></span>
        <span>Sim <b data-debug="sim">${performance.simulationMs.toFixed(2)}ms</b></span>
        <span>Logical <b data-debug="logical">${battle ? battle.battleStatistics.openingPlayerSoldiers + battle.battleStatistics.openingEnemySoldiers : 0}</b></span>
        <span>Alive <b data-debug="alive">${battle ? battle.battleStatistics.alivePlayerSoldiers + battle.battleStatistics.aliveEnemySoldiers : 0}</b></span>
        <span>Rendered <b data-debug="units">${performance.renderedSoldiers}</b></span>
        <span>LOD <b data-debug="lod">${performance.lod}</b></span>
        <span>Full <b data-debug="full">${performance.activeFullAnimations}</b></span>
        <span>Simple <b data-debug="simple">${performance.simplifiedAnimations}</b></span>
        <span>Idle <b data-debug="idle">${performance.idleSoldiers}</b></span>
        <span>Front <b data-debug="front">${performance.frontlineSoldiers}</b></span>
        <span>Arrows <b data-debug="projectiles">${performance.projectiles}</b></span>
        <span>FX <b data-debug="fx">${battle?.effects.length ?? 0}</b></span>
        <span>Memory <b data-debug="memory">${formatBytes(performance.memoryEstimateBytes)}</b></span>
      </div>
      <div class="performance-scenarios">${[100, 400, 800, 1000, 2500].map(count => `<button data-performance="${count}">${count}v${count}</button>`).join("")}</div>
      <div class="performance-scenarios quality-controls">${(["low", "medium", "high"] as const).map(quality => `<button class="${performance.animationQuality === quality ? "active" : ""}" data-animation-quality="${quality}">${quality === "low" ? "低" : quality === "medium" ? "中" : "高"}</button>`).join("")}</div>
      ${battle?.isPerformance ? `<div class="performance-scenarios animation-modes">${([
        ["idle", "待機"], ["march", "行軍"], ["frontline", "前線"], ["volley", "齊射"], ["mixed", "混合"]
      ] as const).map(([mode, label]) => `<button class="${battle.animationLabMode === mode ? "active" : ""}" data-animation-mode="${mode}">${label}</button>`).join("")}</div>` : ""}
      <button data-performance="80" data-enemy-count="600">80v600 潰退驗證</button>
      <button data-action="effects-toggle">特效 ${performance.effectsEnabled ? "ON" : "OFF"}</button>
      ${battle?.isPerformance ? `<button data-action="performance-back">返回部署</button>` : ""}
    </aside>
  `;
}

export function updateDebugOverlay(root: HTMLElement, performance: RendererPerformanceSnapshot, battle: BattleState): void {
  set(root, "fps", performance.fps.toFixed(0));
  set(root, "avg", performance.averageFps.toFixed(0));
  set(root, "min", performance.minFps.toFixed(0));
  set(root, "render", `${performance.renderMs.toFixed(2)}ms`);
  set(root, "animation", `${performance.animationUpdateMs.toFixed(2)}ms`);
  set(root, "sim", `${performance.simulationMs.toFixed(2)}ms`);
  set(root, "units", performance.renderedSoldiers.toString());
  set(root, "logical", (battle.battleStatistics.openingPlayerSoldiers + battle.battleStatistics.openingEnemySoldiers).toString());
  set(root, "alive", (battle.battleStatistics.alivePlayerSoldiers + battle.battleStatistics.aliveEnemySoldiers).toString());
  set(root, "lod", performance.lod.toString());
  set(root, "full", performance.activeFullAnimations.toString());
  set(root, "simple", performance.simplifiedAnimations.toString());
  set(root, "idle", performance.idleSoldiers.toString());
  set(root, "front", performance.frontlineSoldiers.toString());
  set(root, "projectiles", performance.projectiles.toString());
  set(root, "fx", battle.effects.length.toString());
  set(root, "memory", formatBytes(performance.memoryEstimateBytes));
}

function set(root: HTMLElement, key: string, value: string): void {
  const element = root.querySelector<HTMLElement>(`[data-debug='${key}']`);
  if (element) element.textContent = value;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
