import type { BattleState, Phase } from "../../app/game-types";
import { presentationLabels } from "../../data/localization/zh-TW";
import { presentationSettings } from "../../data/presentation-settings";
import { terrains } from "../../data/terrains";

export interface MoraleStatus {
  label: "穩定" | "動搖" | "瀕臨潰退";
  tone: "stable" | "wavering" | "critical";
}

export function renderTopBattleHud(battle: BattleState, phase: Phase, audioMuted = false): string {
  const terrain = terrains.find(item => item.id === battle.stage.terrainId);
  const presentation = battle.presentation;
  const playerMorale = presentation?.playerMorale ?? 1;
  const playerStatus = getMoraleStatus(playerMorale);
  const enemyStatus = getMoraleStatus(presentation?.enemyMorale ?? 1);
  return `
    <header class="top-battle-hud">
      <div class="stage-hud-block"><span>${battle.stage.id}</span><strong>${battle.stage.name}</strong><em>${terrain?.name ?? battle.stage.terrainId}</em></div>
      <section class="command-status-hud" aria-label="戰場軍勢狀態">
        <div class="force-counter player"><span>我方兵力</span><strong data-hud="player-count">${battle.battleStatistics.alivePlayerSoldiers}</strong></div>
        <div class="fixed-army-morale" data-morale-state="${playerStatus.tone}">
          <div class="morale-heading">
            <span>全軍士氣</span>
            <strong data-hud="player-morale-status">${playerStatus.label}</strong>
            <b data-hud="player-morale-value">${Math.round(playerMorale * 100)}%</b>
          </div>
          <i class="morale-track" aria-hidden="true"><b data-hud-bar="player-morale" style="width:${playerMorale * 100}%"></b><u></u><u></u></i>
          <div class="battle-phase-line">
            <span data-hud="phase-label">${presentationLabels[presentation?.phase ?? "DEPLOYMENT"]}</span>
            <i><b data-hud-bar="advantage" style="left:${((presentation?.advantage ?? 0) + 1) * 50}%"></b></i>
          </div>
        </div>
        <div class="force-counter enemy">
          <span>${battle.stage.boss ? "首領軍勢" : "敵方兵力"}</span>
          <strong data-hud="enemy-count">${battle.battleStatistics.aliveEnemySoldiers}</strong>
          <small data-hud="enemy-morale-status">${enemyStatus.label}</small>
        </div>
      </section>
      <nav class="battle-utility-controls" aria-label="戰鬥控制">
        ${([1, 2, 4] as const).map(speed => `<button data-speed="${speed}" class="${battle.speed === speed ? "active" : ""}" aria-label="${speed} 倍速">${speed}×</button>`).join("")}
        <button class="icon-button" data-action="pause" aria-label="${phase === "PAUSED" ? "繼續戰鬥" : "暫停戰鬥"}" title="${phase === "PAUSED" ? "繼續" : "暫停"}">${phase === "PAUSED" ? "▶" : "Ⅱ"}</button>
        <button class="icon-button audio-toggle" data-action="audio" aria-pressed="${audioMuted}" aria-label="${audioMuted ? "開啟音效" : "關閉音效"}" title="${audioMuted ? "音效已關閉" : "音效已開啟"}">${audioMuted ? "×" : "♪"}</button>
        <button class="icon-button" data-action="settings" aria-label="開啟設定" title="設定">⚙</button>
      </nav>
    </header>
  `;
}

export function updateTopBattleHud(root: HTMLElement, battle: BattleState, phase: Phase): void {
  setText(root, "player-count", battle.battleStatistics.alivePlayerSoldiers.toString());
  setText(root, "enemy-count", battle.battleStatistics.aliveEnemySoldiers.toString());
  const playerMorale = battle.presentation?.playerMorale ?? 1;
  const playerStatus = getMoraleStatus(playerMorale);
  const enemyStatus = getMoraleStatus(battle.presentation?.enemyMorale ?? 1);
  setWidth(root, "player-morale", playerMorale * 100);
  setText(root, "player-morale-status", playerStatus.label);
  setText(root, "player-morale-value", `${Math.round(playerMorale * 100)}%`);
  setText(root, "enemy-morale-status", enemyStatus.label);
  setText(root, "phase-label", presentationLabels[battle.presentation?.phase ?? "DEPLOYMENT"]);
  const morale = root.querySelector<HTMLElement>(".fixed-army-morale");
  if (morale) morale.dataset.moraleState = playerStatus.tone;
  const advantage = root.querySelector<HTMLElement>("[data-hud-bar='advantage']");
  if (advantage) advantage.style.left = `${((battle.presentation?.advantage ?? 0) + 1) * 50}%`;
  root.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach(button => button.classList.toggle("active", Number(button.dataset.speed) === battle.speed));
  const pause = root.querySelector<HTMLButtonElement>("[data-action='pause']");
  if (pause) {
    pause.textContent = phase === "PAUSED" ? "▶" : "Ⅱ";
    pause.setAttribute("aria-label", phase === "PAUSED" ? "繼續戰鬥" : "暫停戰鬥");
  }
}

export function getMoraleStatus(value: number): MoraleStatus {
  if (value >= presentationSettings.morale.stableThreshold) return { label: "穩定", tone: "stable" };
  if (value >= presentationSettings.morale.waveringThreshold) return { label: "動搖", tone: "wavering" };
  return { label: "瀕臨潰退", tone: "critical" };
}

function setText(root: HTMLElement, key: string, value: string): void {
  const element = root.querySelector<HTMLElement>(`[data-hud='${key}']`);
  if (element) element.textContent = value;
}

function setWidth(root: HTMLElement, key: string, value: number): void {
  const element = root.querySelector<HTMLElement>(`[data-hud-bar='${key}']`);
  if (element) element.style.width = `${Math.max(0, Math.min(100, value))}%`;
}
