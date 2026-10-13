export const presentationSettings = {
  morale: {
    stableThreshold: 0.68,
    waveringThreshold: 0.38
  },
  situation: {
    minimumBattleTime: 3,
    displaySeconds: 2.6,
    cooldownSeconds: 6.4,
    flankOffset: 145,
    flankThreatDistance: 330,
    rangedThreatDistance: 610,
    frontlinePressureAdvantage: -0.12,
    enemyWaveringAdvantage: 0.2,
    frontlineSurvivalThreshold: 0.48
  },
  mainMenu: {
    playerRows: 7,
    playerColumns: 22,
    enemyRows: 5,
    enemyColumns: 20
  },
  audio: {
    menuDrumInterval: 4.2,
    marchInterval: 1.35,
    casualtyInterval: 0.24,
    volleyInterval: 0.65
  }
} as const;
