import type { CampaignState } from "../app/game-types";
import type { RecruitAmount } from "../army/recruitment-system";
import { countArmyRoster } from "../army/army-roster";
import { troops } from "../data/troops";

const amounts: RecruitAmount[] = [1, 10, 50, 100, "max"];

export function renderRecruitmentPanel(campaign: CampaignState): string {
  const session = campaign.recruitmentSession;
  const defeatRecovery = session?.outcome === "enemy";
  return `
    <section class="recruitment-panel">
      <header><div><span>${defeatRecovery ? "敗戰補給" : "戰後整備"}</span><h1>${defeatRecovery ? "重整軍勢" : "招募增援"}</h1></div><div class="recruit-resources"><span>◆ <b>${campaign.gold}</b> 金幣</span><span>軍勢 <b>${countArmyRoster(campaign.armyRoster)}</b></span><span>本次 +${session ? countArmyRoster(session.recruited) : 0}</span></div></header>
      <div class="recruit-card-grid">${troops.map(troop => {
        const recruited = session?.recruited[troop.id] ?? 0;
        return `
          <article class="recruit-card troop-${troop.id}">
            <div class="recruit-unit-visual"><i></i><b></b></div>
            <div class="recruit-copy"><span>${troop.name}</span><strong>現有 ${campaign.armyRoster[troop.id]}${recruited ? ` · 本次 +${recruited}` : ""}</strong><small>${troop.description}</small><em>${troop.recruitmentCost} 金幣 / 人</em></div>
            <div class="recruit-actions">${amounts.map(amount => {
              const requested = amount === "max" ? 1 : amount;
              const disabled = campaign.gold < troop.recruitmentCost * requested;
              return `<button data-recruit="${troop.id}" data-amount="${amount}" ${disabled ? "disabled" : ""}>${amount === "max" ? "最大" : `+${amount}`}</button>`;
            }).join("")}</div>
          </article>
        `;
      }).join("")}</div>
      <footer><div><span>本次花費 ${session?.goldSpent ?? 0}</span><strong>軍團總戰力 ${calculatePower(campaign)}</strong></div><button class="game-button primary" data-action="complete-recruitment">${defeatRecovery ? "整備完成，重試本關" : "確認軍備，前往下一關"}</button></footer>
    </section>
  `;
}

function calculatePower(campaign: CampaignState): number {
  return troops.reduce((total, troop) => {
    const unitPower = troop.baseHp * 0.35 + troop.attack * 4 + troop.defense * 3;
    return total + Math.round(campaign.armyRoster[troop.id] * unitPower);
  }, 0);
}
