import type { CampaignState, RecruitmentSession, Side } from "../app/game-types";
import { createDefaultCampaign } from "../app/game-state";
import { balance } from "../data/balance";

interface LegacyRecruitmentSession extends Partial<RecruitmentSession> {
  victoryBattleId?: string;
}

type LegacyCampaign = Omit<Partial<CampaignState>, "recruitmentSession"> & {
  campaignSeed?: number;
  recruitmentSession?: LegacyRecruitmentSession | null;
};

export function migrateCampaign(saveVersion: number, campaign: LegacyCampaign): CampaignState {
  if (![2, 3, balance.saveVersion].includes(saveVersion)) {
    throw new Error(`不支援的存檔版本：${saveVersion}`);
  }
  const base = createDefaultCampaign(campaign.campaignSeed);
  const legacySession = campaign.recruitmentSession;
  const migrated: CampaignState = {
    ...base,
    ...campaign,
    saveVersion: balance.saveVersion,
    armyRoster: { ...base.armyRoster, ...campaign.armyRoster },
    upgrades: { ...base.upgrades, ...campaign.upgrades },
    settings: { ...base.settings, ...campaign.settings },
    unlockedTroops: [...(campaign.unlockedTroops ?? base.unlockedTroops)],
    unlockedFormations: [...(campaign.unlockedFormations ?? base.unlockedFormations)],
    rewardHistory: [...(campaign.rewardHistory ?? [])],
    processedBattleIds: [...(campaign.processedBattleIds ?? [])],
    recruitmentSession: legacySession
      ? {
          stageIndex: legacySession.stageIndex ?? base.stageIndex,
          sourceBattleId: legacySession.sourceBattleId ?? legacySession.victoryBattleId ?? "legacy-recruitment",
          outcome: validOutcome(legacySession.outcome),
          beforeRecruitmentRoster: {
            ...base.armyRoster,
            ...legacySession.beforeRecruitmentRoster
          },
          recruited: {
            swordsman: 0,
            phalanx: 0,
            archer: 0,
            ...legacySession.recruited
          },
          goldAtStart: legacySession.goldAtStart ?? campaign.gold ?? base.gold,
          goldSpent: legacySession.goldSpent ?? 0
        }
      : null
  };
  return migrated;
}

export function migrationStatus(): string {
  return "支援 V2 saveVersion 2、3 自動遷移至 saveVersion 4。";
}

function validOutcome(outcome: Side | undefined): Side {
  return outcome === "enemy" ? "enemy" : "player";
}
