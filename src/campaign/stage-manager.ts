import type { CampaignState, StageData } from "../app/game-types";
import { stages } from "../data/stages";

export class StageManager {
  current(campaign: CampaignState): StageData {
    return stages[Math.min(campaign.stageIndex, stages.length - 1)];
  }

  all(): StageData[] {
    return stages;
  }
}
