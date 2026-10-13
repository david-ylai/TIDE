export interface TerrainData {
  id: string;
  name: string;
  description: string;
  moveSpeedMultiplier: number;
  rangedRangeMultiplier: number;
  frontageMultiplier: number;
  color: string;
}

export const terrains: TerrainData[] = [
  {
    id: "plains",
    name: "平原",
    description: "開闊戰場，軍隊容易展開。",
    moveSpeedMultiplier: 1,
    rangedRangeMultiplier: 1,
    frontageMultiplier: 1,
    color: "#50643e"
  },
  {
    id: "narrow",
    name: "狹窄通道",
    description: "接敵寬度下降，前排更容易形成瓶頸。",
    moveSpeedMultiplier: 0.96,
    rangedRangeMultiplier: 1,
    frontageMultiplier: 0.45,
    color: "#505347"
  },
  {
    id: "swamp",
    name: "沼澤",
    description: "推進速度下降，遠程消耗時間增加。",
    moveSpeedMultiplier: 0.62,
    rangedRangeMultiplier: 1.05,
    frontageMultiplier: 0.8,
    color: "#3e5a48"
  },
  {
    id: "swampPass",
    name: "泥地窄橋",
    description: "沼澤與狹道疊加，盾兵卡位價值提高。",
    moveSpeedMultiplier: 0.58,
    rangedRangeMultiplier: 1.05,
    frontageMultiplier: 0.42,
    color: "#435345"
  },
  {
    id: "forest",
    name: "森林",
    description: "遮蔽物降低遠程優勢。",
    moveSpeedMultiplier: 0.9,
    rangedRangeMultiplier: 0.75,
    frontageMultiplier: 0.85,
    color: "#334f3b"
  },
  {
    id: "highlands",
    name: "高地",
    description: "遠程射程提高，弓兵價值增加。",
    moveSpeedMultiplier: 0.94,
    rangedRangeMultiplier: 1.24,
    frontageMultiplier: 0.9,
    color: "#4c5c42"
  },
  {
    id: "splitForest",
    name: "森林雙路",
    description: "敵軍從雙路壓迫，考驗前排配置。",
    moveSpeedMultiplier: 0.88,
    rangedRangeMultiplier: 0.85,
    frontageMultiplier: 0.75,
    color: "#354a37"
  }
];
