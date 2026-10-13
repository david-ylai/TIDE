import type { CampaignState, StageData, UIState } from "../../app/game-types";
import { countArmyRoster } from "../../army/army-roster";
import { getHero } from "../../data/heroes";
import { troops } from "../../data/troops";
import { renderFormationPicker } from "../components/formation-card";
import { renderStageSummary } from "../components/stage-summary";

export function renderPreparationScreen(campaign: CampaignState, ui: UIState, stage: StageData): string {
  const hero = getHero(campaign.selectedHeroId);
  const total = countArmyRoster(campaign.armyRoster);
  return `
    <main class="screen-layer preparation-screen">
      <header class="preparation-topbar">
        <div><span>部署階段</span><strong>${stage.id} ${stage.name}</strong></div>
        <div class="resource-chips"><span>◆ ${campaign.gold}</span><span>軍勢 ${total}</span><span>${hero?.name ?? "未選英雄"}</span></div>
      </header>
      <aside class="floating-intel-panel">${renderStageSummary(stage, "compact")}<details><summary>查看完整情報</summary><p>${stage.tutorialHints.slice(0, 2).join(" ")}</p><div>${stage.enemyGroups.map(group => `${troops.find(troop => troop.id === group.troopTypeId)?.name} × ${group.count}`).join(" · ")}</div></details></aside>
      <div class="deployment-label"><span>我方部署區</span><b>${total} 名士兵將依陣型一人一位列陣</b></div>
      <footer class="deployment-dock">
        ${renderFormationPicker(ui, true)}
        <div class="roster-strip">${troops.map(troop => `<span><i class="troop-icon troop-${troop.id}"></i>${troop.name}<b>${campaign.armyRoster[troop.id]}</b></span>`).join("")}</div>
        <button class="game-button primary battle-start" data-action="battle" ${total <= 0 ? "disabled" : ""}>全軍出擊 <span>▶</span></button>
      </footer>
    </main>
  `;
}
