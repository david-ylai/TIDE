import type { BattleState, CampaignState, Phase, UIState } from "../../app/game-types";
import { troops } from "../../data/troops";
import { renderFormationBadge } from "../components/formation-card";
import { renderBattleEventBanner } from "../hud/battle-event-banner";
import { renderBattleSituationBanner } from "../hud/battle-situation-banner";
import { renderBottomCommandBar } from "../hud/bottom-command-bar";
import { renderTopBattleHud } from "../hud/top-battle-hud";

export function renderBattleScreen(_campaign: CampaignState, ui: UIState, battle: BattleState, phase: Phase): string {
  return `
    <main class="screen-layer battle-screen">
      ${renderTopBattleHud(battle, phase, ui.audioMuted)}
      ${renderBattleEventBanner(battle)}
      ${renderBattleSituationBanner(battle)}
      <aside class="battle-summary player-summary" data-drawer="player">
        <button class="drawer-toggle" data-drawer-toggle="player" aria-label="收合我方軍勢">‹</button>
        <header><span>我方軍勢</span><strong data-hud="player-summary-count">${battle.battleStatistics.alivePlayerSoldiers}</strong></header>
        <div>${troops.map(troop => `<span>${troop.name}<b data-force-troop="player-${troop.id}">${battle.playerGroups.filter(group => group.troopTypeId === troop.id).reduce((sum, group) => sum + group.aliveCount, 0)}</b></span>`).join("")}</div>
        ${renderFormationBadge(ui.selectedFormationId)}
      </aside>
      <aside class="battle-summary enemy-summary" data-drawer="enemy">
        <button class="drawer-toggle" data-drawer-toggle="enemy" aria-label="收合敵方軍勢">›</button>
        <header><span>敵方軍勢</span><strong data-hud="enemy-summary-count">${battle.battleStatistics.aliveEnemySoldiers}</strong></header>
        <div>${troops.map(troop => `<span>${troop.name}<b data-force-troop="enemy-${troop.id}">${battle.enemyGroups.filter(group => group.troopTypeId === troop.id).reduce((sum, group) => sum + group.aliveCount, 0)}</b></span>`).join("")}</div>
      </aside>
      ${renderBottomCommandBar(battle, phase, ui.selectedFormationId)}
      ${phase === "PAUSED" ? `<div class="pause-dialog"><span>Ⅱ</span><strong>戰鬥暫停</strong><p>模擬、傷害與技能冷卻均已停止</p><button class="game-button primary" data-action="pause">繼續戰鬥</button></div>` : ""}
      ${ui.openPanel === "settings" ? renderSettingsPanel(ui) : ""}
    </main>
  `;
}

export function updateForceSummaries(root: HTMLElement, battle: BattleState): void {
  for (const side of ["player", "enemy"] as const) {
    const groups = side === "player" ? battle.playerGroups : battle.enemyGroups;
    for (const troop of troops) {
      const value = groups.filter(group => group.troopTypeId === troop.id).reduce((sum, group) => sum + group.aliveCount, 0);
      const element = root.querySelector<HTMLElement>(`[data-force-troop='${side}-${troop.id}']`);
      if (element) element.textContent = value.toString();
    }
  }
  const enemy = root.querySelector<HTMLElement>("[data-hud='enemy-summary-count']");
  if (enemy) enemy.textContent = battle.battleStatistics.aliveEnemySoldiers.toString();
  const player = root.querySelector<HTMLElement>("[data-hud='player-summary-count']");
  if (player) player.textContent = battle.battleStatistics.alivePlayerSoldiers.toString();
}

function renderSettingsPanel(ui: UIState): string {
  return `<div class="settings-popover"><header><strong>戰鬥選項</strong><button class="icon-button" data-action="settings" aria-label="關閉設定">×</button></header><p>拖曳戰場可平移鏡頭，滾輪可縮放。Space 暫停，Q 施放英雄技能。</p><div class="quality-selector" role="group" aria-label="動畫品質"><span>動畫品質</span>${(["low", "medium", "high"] as const).map(value => `<button class="${ui.animationQuality === value ? "active" : ""}" data-animation-quality="${value}">${value === "low" ? "低" : value === "medium" ? "中" : "高"}</button>`).join("")}</div><button data-action="audio">${ui.audioMuted ? "開啟戰鬥音效" : "關閉戰鬥音效"}</button><button data-action="camera-reset">重置鏡頭</button></div>`;
}
