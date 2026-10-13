import type { BattleResult } from "../app/game-types";
import { troops } from "../data/troops";
import { getHero } from "../data/heroes";

export function renderResultScreen(result: BattleResult, isPerformance: boolean, canRetry = true): string {
  const victory = result.victor === "player";
  const heroData = result.hero ? getHero(result.hero.heroId) : null;
  const postBattleTotal = Object.values(result.troopResults).reduce((sum, troop) => sum + troop.postBattleCount, 0);
  const buttons = isPerformance
    ? `<button class="game-button primary" data-action="performance-back">返回準備</button>`
    : victory
      ? `<button class="game-button primary" data-action="recruitment">進入戰後招募</button>`
      : canRetry
        ? `<button class="game-button primary" data-action="recruitment">領取補給並整備</button><button class="game-button" data-action="retry">直接重試</button><button class="game-button" data-action="menu">返回主選單</button>`
        : `<button class="game-button primary" data-action="new">重新開始戰役</button><button class="game-button" data-action="menu">返回主選單</button>`;
  return `
    <section class="result-modal ${victory ? "victory" : "defeat"}">
      <header><span>${victory ? "戰線突破" : "戰線失守"}</span><h1>${victory ? "勝利" : "失敗"}</h1><p>戰鬥時間 ${formatTime(result.elapsedTime)}</p></header>
      <div class="result-key-stats">
        <span><small>擊破敵軍</small><strong>${result.statistics.enemyDeaths}</strong></span>
        <span><small>我方存活</small><strong>${result.statistics.alivePlayerSoldiers}</strong></span>
        <span><small>本關傷兵</small><strong>${result.statistics.wounded}</strong></span>
        <span><small>${victory ? "勝利軍資" : "敗戰補給"}</small><strong>+${result.statistics.goldEarned}</strong></span>
      </div>
      <div class="recovery-notice"><b>全員復歸</b><span>所有傷兵將於下一場戰鬥全部歸隊，不會減少軍隊名冊。</span></div>
      ${victory ? "" : `<div class="recovery-notice defeat-supply"><b>避免卡關</b><span>關卡不會推進；可先用補給金招募增援，再挑戰同一關。</span></div>`}
      <div class="hero-result-line"><span class="mini-hero-portrait role-${heroData?.roleType ?? "melee"}"></span><div><b>${heroData?.name ?? "英雄"}</b><small>${result.hero?.downed ? "本戰倒地，下次戰鬥恢復" : `剩餘生命 ${Math.ceil(result.hero?.hpRemaining ?? 0)}`}</small></div><strong>英雄傷害 ${Math.round(result.hero?.damageDealt ?? 0)}</strong></div>
      <details class="result-details">
        <summary>戰果明細</summary>
        <div class="detail-stat-row"><span>下關兵力 ${postBattleTotal}</span><span>傷兵 ${result.statistics.wounded}</span><span>總傷害 ${Math.round(result.statistics.damageDealt)}</span><span>技能 ${result.statistics.heroSkillUses} 次</span></div>
        <table><thead><tr><th>兵種</th><th>開戰</th><th>存活</th><th>傷兵</th><th>歸隊</th></tr></thead><tbody>${troops.map(troop => {
          const entry = result.troopResults[troop.id];
          return `<tr><th>${troop.name}</th><td>${entry.openingCount}</td><td>${entry.survivingCount}</td><td>${entry.wounded}</td><td>${entry.postBattleCount}</td></tr>`;
        }).join("")}</tbody></table>
      </details>
      <footer>${buttons}</footer>
    </section>
  `;
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}
