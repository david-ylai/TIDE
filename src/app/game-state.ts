import type { CampaignState, UIState } from "./game-types";
import { balance } from "../data/balance";
import { cloneArmyRoster } from "../army/army-roster";

export function createDefaultCampaign(seed = 20260716): CampaignState {
  return {
    saveVersion: balance.saveVersion,
    campaignSeed: seed,
    selectedHeroId: null,
    chapterIndex: 0,
    stageIndex: 0,
    gold: balance.initialGold,
    totalRecruited: 0,
    totalCasualties: 0,
    totalVictories: 0,
    armyRoster: cloneArmyRoster(balance.initialArmyRoster),
    upgrades: {
      swordsmanDamage: 0,
      swordsmanHp: 0,
      phalanxHp: 0,
      phalanxBlock: 0,
      archerRange: 0,
      archerRate: 0,
      heroHp: 0,
      heroDamage: 0,
      heroRange: 0,
      heroSkill: 0
    },
    unlockedTroops: ["swordsman", "phalanx", "archer"],
    unlockedFormations: ["standard", "shieldwall", "protect", "wide"],
    rewardHistory: [],
    processedBattleIds: [],
    recruitmentSession: null,
    settings: { reducedMotion: false, debug: false }
  };
}

export function createDefaultUi(): UIState {
  return {
    currentScreen: "BOOT",
    selectedGroupId: null,
    selectedFormationId: "standard",
    openPanel: "recruit",
    activeModal: null,
    cameraZoom: 1,
    cameraOffset: { x: 0, y: 0 },
    debugVisible: false,
    heroPreviewId: "warrior",
    animationQuality: "medium",
    audioMuted: false,
    notice: null
  };
}

export function cloneCampaign(campaign: CampaignState): CampaignState {
  return {
    ...campaign,
    armyRoster: cloneArmyRoster(campaign.armyRoster),
    upgrades: { ...campaign.upgrades },
    unlockedTroops: [...campaign.unlockedTroops],
    unlockedFormations: [...campaign.unlockedFormations],
    rewardHistory: [...campaign.rewardHistory],
    processedBattleIds: [...campaign.processedBattleIds],
    recruitmentSession: campaign.recruitmentSession
      ? {
          ...campaign.recruitmentSession,
          beforeRecruitmentRoster: cloneArmyRoster(campaign.recruitmentSession.beforeRecruitmentRoster),
          recruited: cloneArmyRoster(campaign.recruitmentSession.recruited)
        }
      : null,
    settings: { ...campaign.settings }
  };
}
