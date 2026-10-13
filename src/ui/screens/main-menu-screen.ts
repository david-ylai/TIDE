import type { CampaignState, StageData } from "../../app/game-types";
import { countArmyRoster } from "../../army/army-roster";
import { zhTW } from "../../data/localization/zh-TW";
import { getHero } from "../../data/heroes";
import { chapters } from "../../data/stages";

export function renderMainMenuScreen(
  campaign: CampaignState,
  stage: StageData,
  canContinue: boolean,
  audioMuted: boolean
): string {
  const chapter = chapters.find(item => item.id === stage.chapterId);
  const hero = campaign.selectedHeroId ? getHero(campaign.selectedHeroId) : null;
  const armyCount = countArmyRoster(campaign.armyRoster);
  return `
    <main class="screen-layer main-menu-screen">
      <header class="menu-topline">
        <span class="frontline-status"><i></i>戰線待命</span>
        <button class="menu-audio-toggle" data-action="audio" aria-pressed="${audioMuted}" aria-label="${audioMuted ? "開啟音效" : "關閉音效"}">
          <span>${audioMuted ? "×" : "♪"}</span>${audioMuted ? "音效關閉" : "音效開啟"}
        </button>
      </header>
      <section class="main-menu-command">
        <div class="title-lockup">
          <span class="title-mark" aria-hidden="true"><i></i><b></b></span>
          <p>軍旗已升起，帶領同一支軍團穿越十五道戰線</p>
          <h1>${zhTW.gameTitle}</h1>
          <strong>TIDEFRONT</strong>
        </div>
        <div class="campaign-resume-strip" aria-label="目前戰役">
          <span><small>戰線</small><b>${stage.id}</b><em>${chapter?.name ?? "草原邊境"} · ${stage.name}</em></span>
          <span><small>領軍英雄</small><b>${hero?.name ?? "尚未選擇"}</b><em>${hero?.role ?? "等待任命"}</em></span>
          <span><small>軍團規模</small><b>${armyCount}</b><em>名士兵整備中</em></span>
        </div>
        <nav class="menu-actions" aria-label="主選單">
          ${canContinue
            ? `<button class="game-button primary" data-action="continue"><span>▶</span>${zhTW.continueCampaign}</button>
               <button class="game-button secondary" data-action="new"><span>＋</span>${zhTW.newCampaign}</button>`
            : `<button class="game-button primary" data-action="new"><span>▶</span>開始戰役</button>`}
          <small>${canContinue ? "從上次戰後整備繼續指揮" : "選擇英雄，建立第一支遠征軍"}</small>
        </nav>
      </section>
      <aside class="menu-battle-caption" aria-hidden="true">
        <span>FRONTLINE COMMAND</span>
        <b>軍團正在集結</b>
        <i></i>
        <small>向北推進</small>
      </aside>
      <div class="version-stamp">V2 · 2.4.1</div>
    </main>
  `;
}
