export const zhTW = {
  gameTitle: "潮境前線",
  gameSubtitle: "大軍團自動戰鬥",
  newCampaign: "開始新戰役",
  continueCampaign: "繼續戰役",
  selectHero: "選擇英雄",
  confirmHero: "由此英雄領軍",
  stageIntel: "戰場情報",
  preparation: "軍團部署",
  enterPreparation: "前往部署",
  startBattle: "全軍出擊",
  recruitment: "戰後招募",
  playerArmy: "我方軍勢",
  enemyArmy: "敵方軍勢",
  morale: "士氣",
  terrain: "地形",
  formation: "陣型",
  tacticalHint: "戰術提示",
  enemyPreview: "敵軍預告",
  gold: "金幣",
  pause: "暫停",
  resume: "繼續",
  cameraReset: "重置鏡頭",
  details: "戰果明細",
  victory: "勝利",
  defeat: "失敗",
  retry: "重試本關",
  returnMenu: "返回主選單",
  recruitAfterBattle: "進入戰後招募",
  completeRecruitment: "確認軍備，前往下一關",
  performanceLab: "效能實驗室"
} as const;

export const presentationLabels = {
  DEPLOYMENT: "軍團列陣",
  ADVANCE: "全軍推進",
  OPENING_VOLLEY: "首輪齊射",
  CLASH: "前線接戰",
  PRESSURE: "戰線拉鋸",
  ROUT: "敵陣動搖",
  VICTORY: "戰線突破",
  DEFEAT: "軍勢潰散"
} as const;

export const battleSituationLabels = {
  FLANK_THREAT: {
    icon: "↗",
    title: "側翼出現突破壓力",
    recommendation: "建議切換護弓陣型",
    formationId: "protect"
  },
  RANGED_PRESSURE: {
    icon: "⇣",
    title: "敵方遠程火力集中",
    recommendation: "建議以盾牆承受齊射",
    formationId: "shieldwall"
  },
  FRONTLINE_GAP: {
    icon: "◇",
    title: "我方前線出現缺口",
    recommendation: "建議收縮為盾牆陣型",
    formationId: "shieldwall"
  },
  FRONT_PRESSURE: {
    icon: "!",
    title: "正面戰線承受壓力",
    recommendation: "建議穩住盾牆",
    formationId: "shieldwall"
  },
  ENEMY_WAVERING: {
    icon: "↑",
    title: "敵軍陣線開始動搖",
    recommendation: "可用標準陣型持續推進",
    formationId: "standard"
  }
} as const;
