import type {
  ArmyGroup,
  ArmyRoster,
  BattleResult,
  BattleState,
  HeroBattleResult,
  TroopBattleResultMap,
  TroopTypeId
} from "../app/game-types";
import { TROOP_TYPE_IDS } from "../army/army-roster";

export function buildTroopBattleResults(beforeBattleRoster: ArmyRoster, playerGroups: ArmyGroup[]): TroopBattleResultMap {
  return Object.fromEntries(
    TROOP_TYPE_IDS.map(troopTypeId => [troopTypeId, buildTroopResult(troopTypeId, beforeBattleRoster, playerGroups)])
  ) as TroopBattleResultMap;
}

export function finalizeBattleResult(battle: BattleState, victor: "player" | "enemy", goldEarned: number): BattleResult {
  if (battle.result) return battle.result;
  const troopResults = buildTroopBattleResults(battle.beforeBattleRoster, battle.playerGroups);
  const results = Object.values(troopResults);
  battle.battleStatistics.permanentCasualties = results.reduce((sum, result) => sum + result.permanentDeaths, 0);
  battle.battleStatistics.wounded = results.reduce((sum, result) => sum + result.wounded, 0);
  battle.battleStatistics.recovered = results.reduce((sum, result) => sum + result.recoveredWounded, 0);
  battle.battleStatistics.goldEarned = Math.max(0, goldEarned);
  battle.battleStatistics.heroDown = battle.hero ? !battle.hero.alive : false;

  const hero: HeroBattleResult | null = battle.hero
    ? {
        heroId: battle.hero.heroId,
        downed: !battle.hero.alive,
        hpRemaining: Math.max(0, battle.hero.hp),
        damageDealt: battle.hero.damageDealt,
        skillUses: battle.hero.skillUses
      }
    : null;

  const result: BattleResult = {
    battleId: battle.battleId,
    stageId: battle.stage.id,
    victor,
    elapsedTime: battle.elapsedTime,
    finalizedAtTick: battle.simulationTick,
    statistics: { ...battle.battleStatistics },
    troopResults,
    hero
  };
  battle.result = result;
  battle.resultFinalized = true;
  return result;
}

function buildTroopResult(
  troopTypeId: TroopTypeId,
  beforeBattleRoster: ArmyRoster,
  playerGroups: ArmyGroup[]
): TroopBattleResultMap[TroopTypeId] {
  const openingCount = beforeBattleRoster[troopTypeId];
  const survivingCount = Math.min(
    openingCount,
    Math.max(
      0,
      playerGroups
        .filter(group => group.troopTypeId === troopTypeId)
        .reduce((sum, group) => sum + group.aliveCount, 0)
    )
  );
  const casualties = Math.max(0, openingCount - survivingCount);
  const permanentDeaths = 0;
  const wounded = casualties;
  const recoveredWounded = wounded;
  return {
    troopTypeId,
    openingCount,
    survivingCount,
    casualties,
    wounded,
    permanentDeaths,
    recoveredWounded,
    postBattleCount: openingCount
  };
}
