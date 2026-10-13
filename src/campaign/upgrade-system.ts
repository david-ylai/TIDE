import type { CampaignState } from "../app/game-types";

export function applyUpgrade(campaign: CampaignState, upgradeId: keyof CampaignState["upgrades"]): void {
  campaign.upgrades[upgradeId] += 1;
}
