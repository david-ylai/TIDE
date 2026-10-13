import type {
  ArmyGroup,
  BattlePresentationPhase,
  BattlePresentationState,
  BattleSituationKind,
  BattleState,
  Side
} from "../app/game-types";
import { balance } from "../data/balance";
import { presentationLabels } from "../data/localization/zh-TW";
import { presentationSettings } from "../data/presentation-settings";
import { spawnEffect } from "./visual-object-pool";

const phaseMinimumDuration: Partial<Record<BattlePresentationPhase, number>> = {
  DEPLOYMENT: 1.25,
  OPENING_VOLLEY: 0.85,
  CLASH: 1.1
};

export function createBattlePresentation(): BattlePresentationState {
  return {
    phase: "DEPLOYMENT",
    phaseElapsed: 0,
    battlelineY: balance.battleHeight / 2,
    advantage: 0,
    playerMorale: 1,
    enemyMorale: 1,
    routingSide: null,
    bannerText: presentationLabels.DEPLOYMENT,
    bannerRemaining: 1.5,
    formationRevision: 0,
    situationCue: null,
    situationRemaining: 0,
    situationCooldown: 0
  };
}

export function updateBattlePresentation(battle: BattleState, dt: number): void {
  const state = battle.presentation ?? (battle.presentation = createBattlePresentation());
  state.phaseElapsed += dt;
  state.bannerRemaining = Math.max(0, state.bannerRemaining - dt);
  if (state.bannerRemaining <= 0) state.bannerText = null;
  state.situationRemaining = Math.max(0, state.situationRemaining - dt);
  state.situationCooldown = Math.max(0, state.situationCooldown - dt);
  if (state.situationRemaining <= 0) state.situationCue = null;

  const player = forceSnapshot(battle.playerGroups);
  const enemy = forceSnapshot(battle.enemyGroups);
  state.playerMorale = player.morale;
  state.enemyMorale = enemy.morale;
  state.advantage = clamp(player.strength - enemy.strength, -1, 1);
  state.battlelineY = calculateBattlelineY(battle);

  const routingSide = selectRoutingSide(battle, player.ratio, enemy.ratio);
  if (routingSide && state.routingSide !== routingSide) {
    state.routingSide = routingSide;
    setRouting(battle, routingSide);
    spawnEffect(battle, {
      x: balance.battleWidth / 2,
      y: state.battlelineY,
      ttl: 2.6,
      radius: 180,
      kind: "rout",
      side: routingSide
    });
  }

  const next = selectPhase(battle, state, routingSide);
  if (next !== state.phase && state.phaseElapsed >= (phaseMinimumDuration[state.phase] ?? 0)) {
    state.phase = next;
    state.phaseElapsed = 0;
    state.bannerText = bannerFor(next, routingSide);
    state.bannerRemaining = next === "VICTORY" || next === "DEFEAT" ? 2.4 : next === "ROUT" ? 3.2 : 1.25;
  }

  if (
    !state.situationCue &&
    state.situationCooldown <= 0 &&
    battle.elapsedTime >= presentationSettings.situation.minimumBattleTime
  ) {
    const cue = selectBattleSituation(battle);
    if (cue) {
      state.situationCue = cue;
      state.situationRemaining = presentationSettings.situation.displaySeconds;
      state.situationCooldown = presentationSettings.situation.cooldownSeconds;
    }
  }
}

export function selectBattleSituation(battle: BattleState): BattleSituationKind | null {
  const state = battle.presentation;
  if (!state || battle.result || state.routingSide || state.phase === "DEPLOYMENT" || state.phase === "ROUT") return null;
  const livingPlayers = battle.playerGroups.filter(group => group.aliveCount > 0);
  const livingEnemies = battle.enemyGroups.filter(group => group.aliveCount > 0);
  if (livingPlayers.length === 0 || livingEnemies.length === 0) return null;

  const playerFrontY = Math.min(...livingPlayers.map(group => group.centerY));
  const enemyFrontY = Math.max(...livingEnemies.map(group => group.centerY));
  const frontDistance = Math.abs(playerFrontY - enemyFrontY);
  const flankThreat = livingEnemies.some(group =>
    group.troopTypeId === "swordsman" &&
    Math.abs(group.centerX - balance.battleWidth / 2) >= presentationSettings.situation.flankOffset &&
    frontDistance <= presentationSettings.situation.flankThreatDistance
  );
  if (flankThreat) return "FLANK_THREAT";

  const rangedPressure = livingEnemies.some(group => group.troopTypeId === "archer") &&
    frontDistance <= presentationSettings.situation.rangedThreatDistance;
  if (rangedPressure) return "RANGED_PRESSURE";

  const openingFrontline = battle.playerGroups
    .filter(group => group.troopTypeId === "phalanx")
    .reduce((sum, group) => sum + group.openingCount, 0);
  const livingFrontline = livingPlayers
    .filter(group => group.troopTypeId === "phalanx")
    .reduce((sum, group) => sum + group.aliveCount, 0);
  if (
    openingFrontline > 0 &&
    livingFrontline / openingFrontline <= presentationSettings.situation.frontlineSurvivalThreshold
  ) return "FRONTLINE_GAP";

  if (
    state.phase === "PRESSURE" &&
    state.advantage <= presentationSettings.situation.frontlinePressureAdvantage
  ) return "FRONT_PRESSURE";
  if (
    state.phase === "PRESSURE" &&
    state.advantage >= presentationSettings.situation.enemyWaveringAdvantage
  ) return "ENEMY_WAVERING";
  return null;
}

export function calculateBattlelineY(battle: BattleState): number {
  const engaged = [...battle.playerGroups, ...battle.enemyGroups].filter(group => group.aliveCount > 0 && group.engaged);
  const candidates = engaged.length > 0
    ? engaged
    : [...battle.playerGroups, ...battle.enemyGroups].filter(group => group.aliveCount > 0);
  if (candidates.length === 0) return balance.battleHeight / 2;
  const total = candidates.reduce((sum, group) => sum + group.aliveCount, 0) || 1;
  return candidates.reduce((sum, group) => sum + group.centerY * group.aliveCount, 0) / total;
}

function selectPhase(
  battle: BattleState,
  state: BattlePresentationState,
  routingSide: Side | null
): BattlePresentationPhase {
  if (battle.result) return battle.result.victor === "player" ? "VICTORY" : "DEFEAT";
  if (routingSide) return "ROUT";
  if (battle.elapsedTime < 1.25) return "DEPLOYMENT";
  const closest = closestForces(battle.playerGroups, battle.enemyGroups);
  const rangedStarted = battle.battleStatistics.rangedDamage > 0 || battle.projectiles.length > 0;
  if (rangedStarted && closest > 115 && state.phase !== "CLASH" && state.phase !== "PRESSURE") return "OPENING_VOLLEY";
  if (closest <= 112 || [...battle.playerGroups, ...battle.enemyGroups].some(group => group.engaged)) {
    const casualtyRatio =
      (battle.battleStatistics.playerDeaths + battle.battleStatistics.enemyDeaths) /
      Math.max(1, battle.battleStatistics.openingPlayerSoldiers + battle.battleStatistics.openingEnemySoldiers);
    return casualtyRatio > 0.08 || Math.abs(state.advantage) > 0.12 ? "PRESSURE" : "CLASH";
  }
  return "ADVANCE";
}

function forceSnapshot(groups: ArmyGroup[]): { ratio: number; morale: number; strength: number } {
  const opening = groups.reduce((sum, group) => sum + group.openingCount, 0) || 1;
  const alive = groups.reduce((sum, group) => sum + group.aliveCount, 0);
  const weightedMorale = groups.reduce((sum, group) => sum + group.morale * group.aliveCount, 0) / Math.max(1, alive);
  const ratio = alive / opening;
  return { ratio, morale: clamp(ratio * weightedMorale, 0, 1), strength: clamp(ratio, 0, 1) };
}

function selectRoutingSide(battle: BattleState, playerRatio: number, enemyRatio: number): Side | null {
  const rout = balance.moraleRout;
  if (battle.elapsedTime < rout.minimumBattleSeconds) return null;
  if (
    (playerRatio <= rout.standardRatio && enemyRatio > rout.standardOpponentRatio) ||
    (playerRatio <= rout.collapseRatio && enemyRatio - playerRatio >= rout.collapseAdvantage)
  ) return "player";
  if (
    (enemyRatio <= rout.standardRatio && playerRatio > rout.standardOpponentRatio) ||
    (enemyRatio <= rout.collapseRatio && playerRatio - enemyRatio >= rout.collapseAdvantage)
  ) return "enemy";
  return null;
}

function setRouting(battle: BattleState, side: Side): void {
  const groups = side === "player" ? battle.playerGroups : battle.enemyGroups;
  for (const group of groups) group.routing = true;
}

function closestForces(players: ArmyGroup[], enemies: ArmyGroup[]): number {
  let closest = Number.POSITIVE_INFINITY;
  for (const player of players) {
    if (player.aliveCount <= 0) continue;
    for (const enemy of enemies) {
      if (enemy.aliveCount <= 0) continue;
      closest = Math.min(closest, Math.hypot(player.centerX - enemy.centerX, player.centerY - enemy.centerY));
    }
  }
  return closest;
}

function bannerFor(phase: BattlePresentationPhase, routingSide: Side | null): string {
  if (phase === "ROUT") return routingSide === "player" ? "我方士氣崩潰" : "敵軍士氣崩潰";
  return presentationLabels[phase];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
