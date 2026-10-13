import type { BattleResult, CampaignState, TroopTypeId } from "../app/game-types";
import { addArmyRosters, cloneArmyRoster, createArmyRoster } from "../army/army-roster";
import { type RecruitAmount, recruit } from "../army/recruitment-system";
import { cloneCampaign } from "../app/game-state";
import { stages } from "../data/stages";

export interface BattleApplication {
  campaign: CampaignState;
  applied: boolean;
}

export interface StageAdvance {
  campaign: CampaignState;
  campaignComplete: boolean;
}

export function applyBattleResult(campaign: CampaignState, result: BattleResult): BattleApplication {
  const next = cloneCampaign(campaign);
  if (next.processedBattleIds.includes(result.battleId)) return { campaign: next, applied: false };

  next.totalCasualties += result.statistics.wounded;
  next.processedBattleIds.push(result.battleId);
  next.gold += result.statistics.goldEarned;
  next.rewardHistory.push(
    `${result.stageId}:${result.battleId}:${result.victor === "player" ? "victory" : "defeat-supply"}-gold-${result.statistics.goldEarned}`
  );
  if (result.victor === "player") {
    next.totalVictories += 1;
  }
  return { campaign: next, applied: true };
}

export function beginRecruitment(campaign: CampaignState, battleResult: BattleResult): CampaignState {
  if (!campaign.processedBattleIds.includes(battleResult.battleId)) {
    throw new Error("戰鬥結果尚未套用，不能進入招募階段。");
  }
  const next = cloneCampaign(campaign);
  if (next.recruitmentSession) return next;
  next.recruitmentSession = {
    stageIndex: next.stageIndex,
    sourceBattleId: battleResult.battleId,
    outcome: battleResult.victor,
    beforeRecruitmentRoster: cloneArmyRoster(next.armyRoster),
    recruited: createArmyRoster(),
    goldAtStart: next.gold,
    goldSpent: 0
  };
  return next;
}

export function recruitDuringCampaign(
  campaign: CampaignState,
  troopTypeId: TroopTypeId,
  amount: RecruitAmount
): CampaignState {
  if (!campaign.recruitmentSession) throw new Error("尚未進入招募階段。");
  const next = cloneCampaign(campaign);
  const result = recruit(next.armyRoster, next.gold, troopTypeId, amount);
  next.armyRoster = result.rosterAfter;
  next.gold = result.goldAfter;
  next.totalRecruited += result.purchased;
  if (next.recruitmentSession) {
    const delta = createArmyRoster();
    delta[troopTypeId] = result.purchased;
    next.recruitmentSession.recruited = addArmyRosters(next.recruitmentSession.recruited, delta);
    next.recruitmentSession.goldSpent += result.cost;
  }
  return next;
}

export function completeRecruitment(campaign: CampaignState): StageAdvance {
  if (!campaign.recruitmentSession) throw new Error("尚未進入招募階段，不能前往下一關。");
  const next = cloneCampaign(campaign);
  const outcome = next.recruitmentSession?.outcome ?? "player";
  next.recruitmentSession = null;
  if (outcome === "enemy") return { campaign: next, campaignComplete: false };
  const campaignComplete = next.stageIndex >= stages.length - 1;
  if (!campaignComplete) next.stageIndex += 1;
  return { campaign: next, campaignComplete };
}
