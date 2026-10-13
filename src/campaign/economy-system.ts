import type { CampaignState } from "../app/game-types";

export function addGold(campaign: CampaignState, amount: number): void {
  if (!Number.isFinite(amount)) throw new Error("金幣數值錯誤。");
  campaign.gold = Math.max(0, campaign.gold + amount);
}
