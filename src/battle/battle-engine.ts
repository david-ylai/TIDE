import type { ArmyRoster, BattleState, CampaignState, StageData, TroopTypeId } from "../app/game-types";
import type { AnimationLabMode, AnimationQuality, AttackEvent } from "../animation/animation-types";
import { SoldierActionState } from "../animation/animation-types";
import { AttackAnimationSystem } from "../animation/attack-animation-system";
import { ArmyGroup } from "../app/game-types";
import { cloneArmyRoster, countArmyRoster, isArmyRosterEmpty, TROOP_TYPE_IDS } from "../army/army-roster";
import { createArmyGroup } from "../army/army-group";
import { FormationSystem } from "../army/formation-system";
import {
  formationTroopOffset,
  PlayerFormationSystem,
  type FormationAnchorSnapshot
} from "../army/player-formation-system";
import { SoldierStore } from "../army/soldier-store";
import { balance } from "../data/balance";
import { SeededRandom } from "../infrastructure/seeded-random";
import { finalizeBattleResult } from "./battle-result";
import { createBattleStatistics, isBattleOver } from "./battle-state";
import {
  type CombatResolution,
  prepareCombatAttack,
  resolvePreparedCombatImpact,
  tickAttackCooldown
} from "./combat-resolution";
import { updateGroupMovement, updateGroupMovementTowardPoint } from "./group-movement";
import { assignTargets } from "./group-targeting";
import { activateHeroSkill } from "./hero-skill-system";
import { applyHeroPassive, createHeroBattleState, updateHero } from "./hero-system";
import { createBattlePresentation, updateBattlePresentation } from "./battle-presentation";
import { attackTypeForTroopIndex } from "../data/attack-animations";
import { qualitySettings } from "../data/quality-settings";
import {
  spawnEffect,
  spawnProjectile,
  trimEffectVisuals,
  trimProjectileVisuals,
  updateVisualPools
} from "./visual-object-pool";

const troopIndex: Record<TroopTypeId, number> = { swordsman: 0, phalanx: 1, archer: 2 };
let battleSequence = 0;

export interface BattleEngineOptions {
  battleId?: string;
  isPerformance?: boolean;
  animationQuality?: AnimationQuality;
  animationLabMode?: AnimationLabMode;
}

export class BattleEngine {
  readonly store = new SoldierStore();
  readonly battle: BattleState;
  private readonly formationSystem = new FormationSystem();
  private readonly attackAnimations = new AttackAnimationSystem();
  private readonly playerFormation: PlayerFormationSystem;
  private readonly rng: SeededRandom;
  private readonly campaignGoldAtStart: number;

  constructor(campaign: CampaignState, stage: StageData, formationId: string, options: BattleEngineOptions = {}) {
    if (isArmyRosterEmpty(campaign.armyRoster)) {
      throw new Error("軍隊名冊目前為 0，無法開始戰鬥。請先進行招募。");
    }
    const stageSnapshot = cloneStage(stage);
    const beforeBattleRoster = cloneArmyRoster(campaign.armyRoster);
    const playerCount = countArmyRoster(beforeBattleRoster);
    const enemyCount = stageSnapshot.enemyGroups.reduce((sum, group) => sum + group.count, 0);
    battleSequence += 1;
    this.campaignGoldAtStart = campaign.gold;
    this.rng = new SeededRandom(campaign.campaignSeed + campaign.stageIndex * 4099);
    this.battle = {
      battleId: options.battleId ?? `battle-${stageSnapshot.id}-${campaign.campaignSeed}-${battleSequence}`,
      stageId: stageSnapshot.id,
      stage: stageSnapshot,
      seed: campaign.campaignSeed,
      beforeBattleRoster,
      selectedHeroId: campaign.selectedHeroId,
      elapsedTime: 0,
      simulationTick: 0,
      paused: false,
      speed: 1,
      result: null,
      resultFinalized: false,
      isPerformance: options.isPerformance ?? false,
      playerGroups: [],
      enemyGroups: [],
      hero: createHeroBattleState(campaign),
      attackEvents: [],
      animationQuality: options.animationQuality ?? "medium",
      animationLabMode: options.animationLabMode ?? "mixed",
      animationMetrics: {
        activeFullAnimations: 0,
        simplifiedAnimations: 0,
        idleSoldiers: playerCount + enemyCount,
        frontlineSoldiers: 0,
        animationUpdateMs: 0,
        memoryEstimateBytes: 0
      },
      projectiles: [],
      effects: [],
      battleStatistics: createBattleStatistics(playerCount, enemyCount),
      presentation: createBattlePresentation()
    };
    this.playerFormation = new PlayerFormationSystem(stageSnapshot, formationId);
    this.createPlayerGroups(beforeBattleRoster, formationId);
    this.createEnemyGroups();
    applyHeroPassive(campaign.selectedHeroId, this.battle.playerGroups);
  }

  step(dt: number): void {
    if (this.battle.paused || this.battle.result) return;
    this.battle.elapsedTime += dt;
    this.battle.simulationTick += 1;
    const activeMovement = !this.battle.isPerformance || this.battle.animationLabMode !== "idle";
    if (activeMovement) this.updateMovement(dt);
    for (const group of [...this.battle.playerGroups, ...this.battle.enemyGroups]) {
      this.formationSystem.updateSoldiers(group, this.store, dt, this.battle.seed);
    }
    if (!activeMovement) this.setIdleAnimationState();
    this.resolveAllCombats(dt);
    const heroFormation = this.battle.hero
      ? this.playerFormation.heroContext(
          this.battle.hero.roleType,
          this.battle.playerGroups.some(group => group.aliveCount > 0)
        )
      : undefined;
    updateHero(this.battle, this.store, dt, heroFormation);
    this.store.updateDying(dt);
    this.updateVisuals(dt);
    this.updateStats();
    updateBattlePresentation(this.battle, dt);
    const routingSide = this.battle.presentation?.routingSide;
    if (
      routingSide &&
      this.battle.presentation?.phase === "ROUT" &&
      this.battle.presentation.phaseElapsed >= balance.routResolutionSeconds
    ) {
      this.finish(routingSide === "player" ? "enemy" : "player");
    } else if (isBattleOver(this.battle)) {
      this.finish();
    }
  }

  useHeroSkill(): boolean {
    return activateHeroSkill(this.battle, this.store);
  }

  setFormation(formationId: string): void {
    this.playerFormation.setFormation(formationId);
    for (const group of this.battle.playerGroups) {
      group.formationId = formationId;
      this.formationSystem.apply(group, this.store, this.battle.seed);
    }
    if (this.battle.presentation) this.battle.presentation.formationRevision += 1;
  }

  getFormationAnchor(): FormationAnchorSnapshot {
    return this.playerFormation.snapshot();
  }

  setAnimationQuality(quality: AnimationQuality): void {
    this.battle.animationQuality = quality;
  }

  setAnimationLabMode(mode: AnimationLabMode): void {
    if (!this.battle.isPerformance) return;
    this.battle.animationLabMode = mode;
  }

  private createPlayerGroups(roster: ArmyRoster, formationId: string): void {
    let groupId = 1;
    for (const troopTypeId of TROOP_TYPE_IDS) {
      const count = roster[troopTypeId];
      if (count <= 0) continue;
      const formationOffset = formationTroopOffset(formationId, troopTypeId);
      const group = createArmyGroup(
        groupId,
        "player",
        troopTypeId,
        count,
        balance.battleWidth / 2 + formationOffset.x,
        this.battle.stage.startingPositions.playerY + formationOffset.y,
        formationId
      );
      this.battle.playerGroups.push(group);
      this.spawnGroup(group, troopIndex[troopTypeId]);
      groupId += 1;
    }
  }

  private createEnemyGroups(): void {
    let groupId = 100;
    for (const groupData of this.battle.stage.enemyGroups) {
      const group = createArmyGroup(
        groupId,
        "enemy",
        groupData.troopTypeId,
        groupData.count,
        enemyLaneX(groupData.lane),
        enemyStartY(this.battle.stage.startingPositions.enemyY, groupData.troopTypeId),
        "standard"
      );
      this.battle.enemyGroups.push(group);
      this.spawnGroup(group, troopIndex[groupData.troopTypeId]);
      groupId += 1;
    }
  }

  private spawnGroup(group: ArmyGroup, troopType: number): void {
    const offsets = Array.from({ length: group.totalCount }, () => ({
      x: this.rng.range(-3, 3),
      y: this.rng.range(-3, 3)
    }));
    this.store.createBatch(group.id, troopType, group.side, offsets.length, group.centerX, group.centerY, offsets);
    this.formationSystem.apply(group, this.store, this.battle.seed);
  }

  private resolveAllCombats(dt: number): void {
    const started = now();
    for (const group of [...this.battle.playerGroups, ...this.battle.enemyGroups]) tickAttackCooldown(group, dt);
    if (!this.battle.isPerformance || this.battle.animationLabMode !== "idle" && this.battle.animationLabMode !== "march") {
      this.scheduleSideAttacks(this.battle.playerGroups, this.battle.enemyGroups);
      this.scheduleSideAttacks(this.battle.enemyGroups, this.battle.playerGroups);
    }
    this.attackAnimations.update(this.battle, this.store, {
      release: event => this.releaseProjectileVisuals(event),
      impact: event => this.resolveAttackImpact(event)
    });
    this.battle.animationMetrics.animationUpdateMs = now() - started;
    this.battle.animationMetrics.memoryEstimateBytes = this.store.memoryEstimateBytes();
  }

  private recordPlayerCombat(resolution: CombatResolution): void {
    this.battle.battleStatistics.damageDealt += resolution.damage;
    if (resolution.ranged) this.battle.battleStatistics.rangedDamage += resolution.damage;
  }

  private recordCombatVisuals(defender: ArmyGroup, resolution: CombatResolution): void {
    if (resolution.damage <= 0) return;
    const hitSoldierId = resolution.hitSoldierIds[0];
    const x = hitSoldierId === undefined ? defender.centerX : this.store.positionsX[hitSoldierId];
    const y = hitSoldierId === undefined ? defender.centerY : this.store.positionsY[hitSoldierId];
    const blocked = defender.troopTypeId === "phalanx" && resolution.deaths === 0;
    spawnEffect(this.battle, {
      x,
      y,
      ttl: resolution.deaths > 0 ? 0.32 : 0.16,
      radius: resolution.deaths > 0 ? Math.min(54, 16 + resolution.deaths * 2) : 14,
      kind: resolution.deaths > 0 ? "death" : blocked ? "shield-block" : "hit",
      side: defender.side
    });
    const cap = qualitySettings[this.battle.animationQuality].effectVisualCap;
    trimEffectVisuals(this.battle, cap);
  }

  private releaseProjectileVisuals(event: AttackEvent): void {
    if (event.attackType !== "bow") return;
    const attacker = this.findGroup(event.attackerGroupId);
    const defender = this.findGroup(event.targetGroupId);
    if (!attacker || !defender) return;
    const cap = qualitySettings[this.battle.animationQuality].projectileVisualCap;
    const available = cap - this.battle.projectiles.length;
    const arrows = Math.max(0, Math.min(available, 3 + Math.ceil(event.visualSoldierIds.length / 9)));
    const ttl = Math.max(1 / balance.simulationHz, (event.impactTick - event.releaseTick) / balance.simulationHz);
    for (let i = 0; i < arrows; i += 1) {
      const lateral = (i - (arrows - 1) / 2) * 11;
      const soldierId = event.visualSoldierIds[(i * 7) % Math.max(1, event.visualSoldierIds.length)];
      const startX = soldierId === undefined ? attacker.centerX + lateral : this.store.positionsX[soldierId];
      const startY = soldierId === undefined ? attacker.centerY : this.store.positionsY[soldierId] - 7;
      spawnProjectile(this.battle, {
        x: startX,
        y: startY,
        targetX: defender.centerX + lateral * 0.42,
        targetY: defender.centerY,
        ttl,
        side: attacker.side,
        kind: "arrow",
        arcHeight: 46 + (i % 4) * 8,
        attackEventId: event.id
      });
    }
    trimProjectileVisuals(this.battle, cap);
  }

  private combatSeed(attacker: ArmyGroup, defender: ArmyGroup): number {
    return this.battle.seed + this.battle.simulationTick * 17 + attacker.id * 19 + defender.id;
  }

  private updateStats(): void {
    const stats = this.battle.battleStatistics;
    stats.alivePlayerSoldiers = this.battle.playerGroups.reduce((sum, group) => sum + group.aliveCount, 0);
    stats.aliveEnemySoldiers = this.battle.enemyGroups.reduce((sum, group) => sum + group.aliveCount, 0);
    stats.playerDeaths = stats.openingPlayerSoldiers - stats.alivePlayerSoldiers;
    stats.enemyDeaths = stats.openingEnemySoldiers - stats.aliveEnemySoldiers;
  }

  private updateVisuals(dt: number): void {
    updateVisualPools(this.battle, dt);
  }

  private updateMovement(dt: number): void {
    assignTargets(this.battle.playerGroups, this.battle.enemyGroups);
    assignTargets(this.battle.enemyGroups, this.battle.playerGroups);
    this.playerFormation.update(this.battle, dt);
    const playerSoldiersAlive = this.battle.playerGroups.some(group => group.aliveCount > 0);
    for (const group of this.battle.enemyGroups) {
      if (!playerSoldiersAlive && this.battle.hero?.alive) {
        updateGroupMovementTowardPoint(group, this.battle.hero.x, this.battle.hero.y, this.battle.stage, dt);
      } else {
        updateGroupMovement(group, this.battle.playerGroups, this.battle.stage, dt);
      }
    }
  }

  private scheduleSideAttacks(attackers: ArmyGroup[], defenders: ArmyGroup[]): void {
    for (const attacker of attackers) {
      if (this.attackAnimations.hasPendingAttack(this.battle, attacker.id)) continue;
      if (this.battle.isPerformance && !this.modeAllows(attacker.troopTypeId)) continue;
      const defender = defenders.find(group => group.id === attacker.targetGroupId && group.aliveCount > 0);
      if (!defender) continue;
      const prepared = prepareCombatAttack(
        attacker,
        defender,
        this.battle.stage,
        this.combatSeed(attacker, defender)
      );
      if (!prepared) continue;
      this.attackAnimations.schedule(
        this.battle,
        this.store,
        attacker,
        defender,
        attackTypeForTroopIndex(troopIndex[attacker.troopTypeId]),
        prepared.payload
      );
    }
  }

  private resolveAttackImpact(event: AttackEvent): void {
    const attacker = this.findGroup(event.attackerGroupId);
    const defender = this.findGroup(event.targetGroupId);
    if (!attacker || !defender || attacker.aliveCount <= 0 || defender.aliveCount <= 0) return;
    const resolution = resolvePreparedCombatImpact(
      defender,
      this.store,
      event.damagePayload,
      this.battle.simulationTick
    );
    if (attacker.side === "player") this.recordPlayerCombat(resolution);
    this.recordCombatVisuals(defender, resolution);
  }

  private findGroup(id: number): ArmyGroup | undefined {
    return [...this.battle.playerGroups, ...this.battle.enemyGroups].find(group => group.id === id);
  }

  private modeAllows(troopTypeId: TroopTypeId): boolean {
    if (this.battle.animationLabMode === "frontline") return troopTypeId !== "archer";
    if (this.battle.animationLabMode === "volley") return troopTypeId === "archer";
    return this.battle.animationLabMode === "mixed";
  }

  private setIdleAnimationState(): void {
    for (let id = 0; id < this.store.createdCount; id += 1) {
      if (!this.store.aliveFlags[id]) continue;
      this.store.actionStates[id] = SoldierActionState.Idle;
      this.store.animationPhases[id] = this.store.locomotionPhases[id];
    }
  }

  private finish(victorOverride?: "player" | "enemy"): void {
    if (this.battle.resultFinalized) return;
    const enemyDown = this.battle.battleStatistics.aliveEnemySoldiers <= 0;
    const victor = victorOverride ?? (enemyDown ? "player" : "enemy");
    const victoryGold = Math.round(this.battle.stage.rewards.gold * balance.victoryGoldMultiplier);
    const defeatSupplyTarget = Math.max(
      balance.defeatSupplyMinimumGold,
      Math.round(this.battle.stage.rewards.gold * balance.defeatSupplyRewardMultiplier)
    );
    const goldEarned = victor === "player"
      ? victoryGold
      : Math.max(0, defeatSupplyTarget - this.campaignGoldAtStart);
    finalizeBattleResult(
      this.battle,
      victor,
      goldEarned
    );
    if (this.battle.presentation) {
      this.battle.presentation.phase = victor === "player" ? "VICTORY" : "DEFEAT";
      this.battle.presentation.phaseElapsed = 0;
      this.battle.presentation.bannerText = victor === "player" ? "戰線突破" : "軍勢潰散";
      this.battle.presentation.bannerRemaining = 2.4;
    }
  }
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

function cloneStage(stage: StageData): StageData {
  return {
    ...stage,
    enemyGroups: stage.enemyGroups.map(group => ({ ...group })),
    rewards: { ...stage.rewards },
    startingPositions: { ...stage.startingPositions },
    tutorialHints: [...stage.tutorialHints]
  };
}

function enemyStartY(baseY: number, troopTypeId: TroopTypeId): number {
  if (troopTypeId === "phalanx") return baseY + 80;
  if (troopTypeId === "archer") return baseY - 85;
  return baseY + 25;
}

function enemyLaneX(lane: "center" | "left" | "right" | "wide"): number {
  if (lane === "left") return 390;
  if (lane === "right") return 810;
  return 600;
}
