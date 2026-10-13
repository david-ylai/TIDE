import type { BattleResult, CampaignState } from "../app/game-types";
import { applyBattleResult } from "./campaign-manager";

export function applyBattleRewards(campaign: CampaignState, result: BattleResult): CampaignState {
  return applyBattleResult(campaign, result).campaign;
}
