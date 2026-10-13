import type { CampaignState, StageData } from "../../app/game-types";
import { countArmyRoster } from "../../army/army-roster";
import { renderStageSummary } from "../components/stage-summary";

export function renderStageIntelScreen(campaign: CampaignState, stage: StageData): string {
  return `
    <main class="screen-layer stage-intel-screen">
      <div class="dossier-panel">
        <span class="panel-eyebrow">下一場戰鬥</span>
        ${renderStageSummary(stage)}
        <div class="dossier-resources"><span>現有軍勢 <b>${countArmyRoster(campaign.armyRoster)}</b></span><span>軍資 <b>${campaign.gold}</b></span></div>
        <button class="game-button primary" data-action="prepare">前往部署 <span>→</span></button>
      </div>
      <div class="route-marker" aria-hidden="true"><span>我方集結地</span><i></i><b>敵軍方向</b></div>
    </main>
  `;
}
