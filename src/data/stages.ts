import type { StageData } from "../app/game-types";

export interface ChapterData {
  id: string;
  name: string;
  theme: string;
  description: string;
}

export const chapters: ChapterData[] = [
  { id: "chapter-1", name: "草原邊境", theme: "基礎戰鬥、人海、前後排概念", description: "讓玩家理解英雄、招募與前後排。" },
  { id: "chapter-2", name: "沼澤古道", theme: "地形減速、遠程消耗、戰線拖延", description: "地形開始改變兵種價值。" },
  { id: "chapter-3", name: "森林高地", theme: "視線限制、高地優勢、分散敵人", description: "要求根據地形調整配置。" }
];

export const stages: StageData[] = [
  stage("1-1", "chapter-1", 1, "英雄試煉", "英雄帶領 24 名刀兵完成第一場戰鬥。", "plains", [{ troopTypeId: "swordsman", count: 12, lane: "center" }], 30, ["英雄與 24 名刀兵會一同向上推進。"]),
  stage("1-2", "chapter-1", 2, "平原初戰", "開始招募小兵，體驗刀兵人海。", "plains", [{ troopTypeId: "swordsman", count: 36, lane: "wide" }], 45, ["刀兵便宜，適合快速補足數量。"]),
  stage("1-3", "chapter-1", 3, "前後排教學", "加入弓箭手價值，理解後排保護。", "plains", [{ troopTypeId: "swordsman", count: 45, lane: "wide" }], 55, ["弓箭手需要前排吸收傷害。"]),
  stage("1-4", "chapter-1", 4, "狹窄入口", "槍盾兵卡位價值明顯。", "narrow", [{ troopTypeId: "swordsman", count: 42, lane: "center" }, { troopTypeId: "phalanx", count: 10, lane: "center" }], 65, ["狹道會降低同時接敵數量。"]),
  stage("1-5", "chapter-1", 5, "草原巨獸", "首領會擊退前排。", "plains", [{ troopTypeId: "phalanx", count: 1, lane: "center" }, { troopTypeId: "swordsman", count: 58, lane: "wide" }], 90, ["前排扛住，後排輸出。"], "grassBeast"),
  stage("2-1", "chapter-2", 1, "沼澤初見", "中段沼澤降低推進速度。", "swamp", [{ troopTypeId: "swordsman", count: 70, lane: "wide" }], 80, ["沼澤會拖慢雙方推進。"]),
  stage("2-2", "chapter-2", 2, "重甲推進", "敵人血量較高。", "swamp", [{ troopTypeId: "phalanx", count: 35, lane: "center" }, { troopTypeId: "swordsman", count: 42, lane: "wide" }], 95, ["需要足夠輸出突破重甲。"]),
  stage("2-3", "chapter-2", 3, "快速突襲", "快速敵人壓迫後排。", "swamp", [{ troopTypeId: "swordsman", count: 96, lane: "wide" }], 110, ["保護弓箭手不要被突破。"]),
  stage("2-4", "chapter-2", 4, "泥地窄橋", "沼澤與狹窄通道結合。", "swampPass", [{ troopTypeId: "swordsman", count: 88, lane: "center" }, { troopTypeId: "phalanx", count: 28, lane: "center" }], 125, ["槍盾兵可卡住窄口，弓箭手消耗敵人。"]),
  stage("2-5", "chapter-2", 5, "沼澤巨魔", "慢速高血量首領。", "swamp", [{ troopTypeId: "phalanx", count: 3, lane: "center" }, { troopTypeId: "swordsman", count: 110, lane: "wide" }], 150, ["遠程消耗首領最穩定。"], "swampTroll"),
  stage("3-1", "chapter-3", 1, "森林入口", "森林限制弓箭手射程。", "forest", [{ troopTypeId: "swordsman", count: 130, lane: "wide" }], 135, ["森林中近戰價值提高。"]),
  stage("3-2", "chapter-3", 2, "高地射手", "高地提升我方射程。", "highlands", [{ troopTypeId: "archer", count: 55, lane: "wide" }, { troopTypeId: "swordsman", count: 95, lane: "center" }], 150, ["弓箭手在高地更強。"]),
  stage("3-3", "chapter-3", 3, "雙路夾擊", "敵人從兩路壓迫。", "splitForest", [{ troopTypeId: "swordsman", count: 90, lane: "left" }, { troopTypeId: "swordsman", count: 90, lane: "right" }], 165, ["前排配置需要能照顧兩側。"]),
  stage("3-4", "chapter-3", 4, "敵方後排", "加入敵方弓手。", "forest", [{ troopTypeId: "phalanx", count: 60, lane: "center" }, { troopTypeId: "archer", count: 80, lane: "wide" }], 180, ["突破前排後才能處理敵方後排。"]),
  stage("3-5", "chapter-3", 5, "森林守衛", "首領召喚伏擊敵人。", "splitForest", [{ troopTypeId: "phalanx", count: 4, lane: "center" }, { troopTypeId: "swordsman", count: 160, lane: "wide" }, { troopTypeId: "archer", count: 60, lane: "wide" }], 220, ["維持前排與後排壓力平衡。"], "forestWarden")
];

function stage(
  id: string,
  chapterId: string,
  stageNumber: number,
  name: string,
  description: string,
  terrainId: string,
  enemyGroups: StageData["enemyGroups"],
  gold: number,
  tutorialHints: string[],
  boss: string | null = null
): StageData {
  return {
    id,
    chapterId,
    stageNumber,
    name,
    description,
    terrainId,
    enemyGroups,
    enemyHero: null,
    boss,
    rewards: { gold },
    startingPositions: { playerY: 1280, enemyY: 180 },
    recommendedPower: enemyGroups.reduce((sum, group) => sum + group.count, 0),
    tutorialHints
  };
}
