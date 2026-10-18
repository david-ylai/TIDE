export const regimentLevels = {
  1: {
    minimumKills: 0,
    nextLevelKills: 15,
    hpBonus: 0,
    damageBonus: 0,
    equipment: "農夫裝",
  },
  2: {
    minimumKills: 15,
    nextLevelKills: 40,
    hpBonus: 0.05,
    damageBonus: 0.03,
    equipment: "布裝",
  },
  3: {
    minimumKills: 40,
    nextLevelKills: null,
    hpBonus: 0.1,
    damageBonus: 0.06,
    equipment: "盔甲裝",
  },
} as const;
