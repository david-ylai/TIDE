import type { ArmyRoster, StageData } from "../app/game-types";
import { balance } from "../data/balance";

export function createPerformanceStage(requestedPerSide: number, requestedEnemyCount = requestedPerSide): StageData {
  const maxPerSide = Math.floor(balance.maxTechnicalSoldiers / 2);
  const perSide = Math.max(1, Math.min(Math.floor(requestedPerSide), maxPerSide));
  const enemyCount = Math.max(1, Math.min(Math.floor(requestedEnemyCount), maxPerSide));
  const roster = createPerformanceRoster(enemyCount);
  return {
    id: enemyCount === perSide ? `performance-${perSide}` : `performance-${perSide}-vs-${enemyCount}`,
    chapterId: "debug",
    stageNumber: 0,
    name: `效能測試 ${perSide} vs ${enemyCount}`,
    description: "使用程式化角色驗證一人一顯示與 LOD。",
    terrainId: "plains",
    enemyGroups: [
      { troopTypeId: "swordsman", count: roster.swordsman, lane: "left" },
      { troopTypeId: "phalanx", count: roster.phalanx, lane: "center" },
      { troopTypeId: "archer", count: roster.archer, lane: "right" }
    ].filter(group => group.count > 0) as StageData["enemyGroups"],
    enemyHero: null,
    boss: null,
    rewards: { gold: 0 },
    startingPositions: { playerY: 1280, enemyY: 180 },
    recommendedPower: perSide,
    tutorialHints: ["此戰鬥不修改戰役進度或存檔。"]
  };
}

export function createPerformanceRoster(total: number): ArmyRoster {
  const safeTotal = Math.max(1, Math.floor(total));
  const phalanx = Math.floor(safeTotal * 0.3);
  const archer = Math.floor(safeTotal * 0.3);
  return { swordsman: safeTotal - phalanx - archer, phalanx, archer };
}
