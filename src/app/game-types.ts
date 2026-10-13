import type {
  AnimationLabMode,
  AnimationMetrics,
  AnimationQuality,
  AttackEvent
} from "../animation/animation-types";

export type Phase =
  | "BOOT"
  | "MAIN_MENU"
  | "HERO_SELECT"
  | "CAMPAIGN"
  | "STAGE_INTEL"
  | "PREPARATION"
  | "BATTLE"
  | "PAUSED"
  | "RESULT"
  | "RECRUITMENT"
  | "CHAPTER_COMPLETE"
  | "GAME_OVER";

export type Side = "player" | "enemy";
export type TroopRole = "frontline" | "assault" | "ranged";

export interface ArmyRoster {
  swordsman: number;
  phalanx: number;
  archer: number;
}

export type TroopTypeId = keyof ArmyRoster;

export interface UpgradeState {
  swordsmanDamage: number;
  swordsmanHp: number;
  phalanxHp: number;
  phalanxBlock: number;
  archerRange: number;
  archerRate: number;
  heroHp: number;
  heroDamage: number;
  heroRange: number;
  heroSkill: number;
}

export interface RecruitmentSession {
  stageIndex: number;
  sourceBattleId: string;
  outcome: Side;
  beforeRecruitmentRoster: ArmyRoster;
  recruited: ArmyRoster;
  goldAtStart: number;
  goldSpent: number;
}

export interface CampaignState {
  saveVersion: number;
  campaignSeed: number;
  selectedHeroId: string | null;
  chapterIndex: number;
  stageIndex: number;
  gold: number;
  totalRecruited: number;
  totalCasualties: number;
  totalVictories: number;
  armyRoster: ArmyRoster;
  upgrades: UpgradeState;
  unlockedTroops: string[];
  unlockedFormations: string[];
  rewardHistory: string[];
  processedBattleIds: string[];
  recruitmentSession: RecruitmentSession | null;
  settings: {
    reducedMotion: boolean;
    debug: boolean;
  };
}

export interface UIState {
  currentScreen: Phase;
  selectedGroupId: number | null;
  selectedFormationId: string;
  openPanel: "recruit" | "upgrade" | "intel" | "settings" | null;
  activeModal: string | null;
  cameraZoom: number;
  cameraOffset: { x: number; y: number };
  debugVisible: boolean;
  heroPreviewId: string;
  animationQuality: AnimationQuality;
  audioMuted: boolean;
  notice: string | null;
}

export type BattlePresentationPhase =
  | "DEPLOYMENT"
  | "ADVANCE"
  | "OPENING_VOLLEY"
  | "CLASH"
  | "PRESSURE"
  | "ROUT"
  | "VICTORY"
  | "DEFEAT";

export type BattleSituationKind =
  | "FLANK_THREAT"
  | "RANGED_PRESSURE"
  | "FRONTLINE_GAP"
  | "FRONT_PRESSURE"
  | "ENEMY_WAVERING";

export interface BattlePresentationState {
  phase: BattlePresentationPhase;
  phaseElapsed: number;
  battlelineY: number;
  advantage: number;
  playerMorale: number;
  enemyMorale: number;
  routingSide: Side | null;
  bannerText: string | null;
  bannerRemaining: number;
  formationRevision: number;
  situationCue: BattleSituationKind | null;
  situationRemaining: number;
  situationCooldown: number;
}

export interface TroopBattleResult {
  troopTypeId: TroopTypeId;
  openingCount: number;
  survivingCount: number;
  casualties: number;
  wounded: number;
  permanentDeaths: number;
  recoveredWounded: number;
  postBattleCount: number;
}

export type TroopBattleResultMap = Record<TroopTypeId, TroopBattleResult>;

export interface BattleStatistics {
  openingPlayerSoldiers: number;
  openingEnemySoldiers: number;
  alivePlayerSoldiers: number;
  aliveEnemySoldiers: number;
  playerDeaths: number;
  enemyDeaths: number;
  permanentCasualties: number;
  wounded: number;
  recovered: number;
  goldEarned: number;
  damageDealt: number;
  rangedDamage: number;
  heroDamage: number;
  heroSkillUses: number;
  heroDown: boolean;
}

export interface HeroBattleResult {
  heroId: string;
  downed: boolean;
  hpRemaining: number;
  damageDealt: number;
  skillUses: number;
}

export interface BattleResult {
  battleId: string;
  stageId: string;
  victor: Side;
  elapsedTime: number;
  finalizedAtTick: number;
  statistics: BattleStatistics;
  troopResults: TroopBattleResultMap;
  hero: HeroBattleResult | null;
}

export interface ArmyGroup {
  id: number;
  side: Side;
  troopTypeId: TroopTypeId;
  openingCount: number;
  totalCount: number;
  aliveCount: number;
  centerX: number;
  centerY: number;
  targetGroupId: number | null;
  morale: number;
  attackCooldown: number;
  casualtyAccumulator: number;
  formationId: string;
  engaged: boolean;
  damageMultiplier: number;
  damageTakenMultiplier: number;
  skillDamageTakenMultiplier: number;
  rangeMultiplier: number;
  attackIntervalMultiplier: number;
  moveSpeedMultiplier: number;
  routing?: boolean;
}

export type HeroRole = "melee" | "ranged" | "mage";
export type HeroSkillEffect = "frontline-guard" | "arrow-rain" | "arcane-burst";

export interface HeroPassiveDefinition {
  description: string;
  targetTroops: TroopTypeId[] | "all";
  damageMultiplier: number;
  damageTakenMultiplier: number;
  rangeMultiplier: number;
  attackIntervalMultiplier: number;
}

export interface HeroSkillDefinition {
  id: string;
  name: string;
  effect: HeroSkillEffect;
  cooldown: number;
  power: number;
  duration: number;
  radius: number;
  description: string;
}

export interface HeroData {
  id: string;
  name: string;
  description: string;
  role: string;
  roleType: HeroRole;
  hp: number;
  attack: number;
  defense: number;
  attackInterval: number;
  range: number;
  moveSpeed: number;
  passive: HeroPassiveDefinition;
  activeSkill: HeroSkillDefinition;
}

export interface HeroBattleState {
  heroId: string;
  name: string;
  roleType: HeroRole;
  x: number;
  y: number;
  previousX: number;
  previousY: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  attackInterval: number;
  attackRange: number;
  moveSpeed: number;
  skillPowerMultiplier: number;
  attackCooldown: number;
  skillCooldownRemaining: number;
  skillEffectRemaining: number;
  targetGroupId: number | null;
  alive: boolean;
  downedAtTick: number | null;
  damageDealt: number;
  damageTaken: number;
  skillUses: number;
  actionPhase: number;
  actionStartTick: number;
  actionImpactTick: number;
  actionEndTick: number;
  actionTargetGroupId: number | null;
  actionResolved: boolean;
  actionProjectileTriggered: boolean;
}

export interface BattleState {
  battleId: string;
  stageId: string;
  stage: StageData;
  seed: number;
  beforeBattleRoster: ArmyRoster;
  selectedHeroId: string | null;
  elapsedTime: number;
  simulationTick: number;
  paused: boolean;
  speed: 1 | 2 | 4;
  result: BattleResult | null;
  resultFinalized: boolean;
  isPerformance: boolean;
  playerGroups: ArmyGroup[];
  enemyGroups: ArmyGroup[];
  hero: HeroBattleState | null;
  attackEvents: AttackEvent[];
  animationQuality: AnimationQuality;
  animationLabMode: AnimationLabMode;
  animationMetrics: AnimationMetrics;
  projectiles: VisualProjectile[];
  effects: VisualEffect[];
  battleStatistics: BattleStatistics;
  presentation?: BattlePresentationState;
}

export interface VisualProjectile {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  age: number;
  ttl: number;
  side: Side;
  kind?: "arrow" | "arcane";
  arcHeight?: number;
  attackEventId?: number;
}

export interface VisualEffect {
  x: number;
  y: number;
  age: number;
  ttl: number;
  radius?: number;
  kind:
    | "hit"
    | "death"
    | "skill"
    | "hero-hit"
    | "hero-skill"
    | "shield-block"
    | "warrior-rally"
    | "arrow-rain"
    | "arcane-burst"
    | "rout";
  side?: Side;
}

export interface TroopData {
  id: TroopTypeId;
  name: string;
  description: string;
  baseHp: number;
  attack: number;
  defense: number;
  attackInterval: number;
  range: number;
  moveSpeed: number;
  frontage: number;
  morale: number;
  recruitmentCost: number;
  spriteId: string;
  counters: string[];
  tags: TroopRole[];
}

export interface EnemyGroupData {
  troopTypeId: TroopTypeId;
  count: number;
  lane: "center" | "left" | "right" | "wide";
}

export interface StageData {
  id: string;
  chapterId: string;
  stageNumber: number;
  name: string;
  description: string;
  terrainId: string;
  enemyGroups: EnemyGroupData[];
  enemyHero: string | null;
  boss: string | null;
  rewards: { gold: number };
  startingPositions: { playerY: number; enemyY: number };
  recommendedPower: number;
  tutorialHints: string[];
}
