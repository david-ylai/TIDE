export const unitKinds = ["infantry", "spearman", "archer", "cavalry"] as const;
export type UnitKind = (typeof unitKinds)[number];
export type Team = 0 | 1;
export type HeroKind = "warrior" | "ranger" | "mage";
export type SkillStatus =
  | "cast"
  | "cooldown"
  | "noTarget"
  | "wounded"
  | "controlled"
  | "finished"
  | "paused";
export interface SkillReport {
  casts: number;
  hits: number;
  damage: number;
  kills: number;
  last: {
    skill: HeroKind;
    castId: number;
    hits: number;
    damage: number;
    kills: number;
  } | null;
}
export type TerrainKind = "plains" | "bridge" | "swamp" | "forest" | "highland";
export type FormationId = "standard" | "shieldWall" | "archerGuard";
export type MovementIntent =
  "marching" | "engaging" | "holding" | "repositioning";
export type SoldierState = MovementIntent | "windingUp" | "recovering" | "dead";
export interface FormationDefinition {
  readonly id: FormationId;
  readonly name: string;
  readonly shortName: string;
  readonly widthRatio: number;
  readonly columns: number;
  readonly columnSpacing: number;
  readonly rowSpacing: number;
  readonly squadRowSpacing: number;
  readonly order: readonly UnitKind[];
  readonly zones: Readonly<
    Record<UnitKind, "front" | "second" | "middle" | "rear" | "wings">
  >;
  readonly hero: Readonly<
    Record<HeroKind, { readonly initialY: number; readonly escortY: number }>
  >;
}
export interface Point {
  x: number;
  y: number;
}
export type RaidPhase =
  "outward" | "bypass" | "runup" | "impact" | "engaged" | "reform";
export interface CavalryReport {
  runupsCompleted: number;
  effectiveImpacts: number;
  bracedStops: number;
  ridersHittingArchers: number;
  backlineHits: number;
}
export interface UnitStats {
  hp: number;
  armor: number;
  damage: number;
  speed: number;
  range: number;
  radius: number;
  interval: number;
  windup: number;
}
export interface Soldier extends Point {
  leader?: boolean;
  regimentId?: string;
  visualTier?: number;
  garrison?: { regimentId: string; home: Point };
  readonly id: number;
  rosterId: number;
  kind: UnitKind;
  team: Team;
  hero: boolean;
  heroKind?: HeroKind;
  hp: number;
  stats: UnitStats;
  squad: number;
  slotX: number;
  slotY: number;
  prevX: number;
  prevY: number;
  heading: number;
  target: number;
  thinkAt: number;
  targetHeldUntil?: number;
  ranged?: {
    mode: "firing" | "retreating";
    until: number;
    checkAt: number;
    threat: number;
    x: number;
    y: number;
    progressAt: number;
  };
  attackAt: number;
  attackStarted: number;
  castUntil?: number;
  attackTarget: number;
  cooldown: number;
  hitUntil: number;
  deathAt: number;
  moving: boolean;
  movementIntent: MovementIntent;
  readonly state: SoldierState;
  chargeDistance: number;
  chargeReadyAt: number;
  chargeHeading?: number;
  chargeStoppedSeconds?: number;
  chargeArmed?: boolean;
  brace?: { heading: number; readyAt: number };
  control?: { untilTick: number; immuneUntilTick: number };
  avoidance?: {
    destination: Point;
    next?: Point;
    until: number;
    hold?: boolean;
  };
  raid?: { targetSquad: number; phase: RaidPhase; reformUntil?: number };
  recharge?: {
    x: number;
    y: number;
    until: number;
    expires: number;
    restSeconds: number;
    settledUntil?: number;
  };
  facing?: number;
  settling?: boolean;
  slotIndex?: number;
  intendedTravel?: Point;
  stuck?: {
    x: number;
    y: number;
    since: number;
    retryAt: number;
    attempts: number;
    goal: Point;
  };
}
export interface Squad extends Point {
  regimentId?: string;
  deploymentHome?: Point;
  deploymentSlots?: Point[];
  id: number;
  team: Team;
  kind: UnitKind;
  members: number[];
  reformAt: number;
  formation: FormationId;
  advancing?: boolean;
  slots?: Point[];
  home?: Point;
  pendingHome?: Point;
  order?: SquadOrder;
}
export interface SquadOrder {
  targetSquad: number;
  side: -1 | 1;
  phase: "advance" | "outward" | "bypass" | "attack";
  laneX: number;
  reconsiderAt: number;
  destination: Point;
  role: "frontline" | "ranged" | "flanker";
  issuedAtTick: number;
  holdUntilTick: number;
  invalidWhen: readonly (
    "targetDead" | "targetRoleChanged" | "terrainBlocked" | "holdExpired"
  )[];
  routeProgress?: { x: number; y: number; since: number };
  routeAttempts?: number;
  routeDeadline?: number;
  fallbackUntil?: number;
}
export interface RosterEntry {
  regimentId?: string;
  id: number;
  kind: UnitKind;
  wounded: boolean;
}
export interface ArmyBonuses {
  health: number;
  damage: number;
  income: number;
}
export interface Deployment {
  kind: UnitKind;
  count: number;
}
export interface BattleSetup {
  enemyDeployment?: { centerX: number };
  world?: import("./data/battlefields").BattlefieldGeometry;
  highlandId?: import("./data/highlands").HighlandId;
  regiments?: readonly import("./regiment-model").Regiment[];
  enemyHealthScale?: number;
  enemyDamageScale?: number;
  enemyArmorScale?: number;
  enemyEliteCount?: number;
  enemyEliteHealth?: number;
  enemyEliteDamage?: number;
  denseDeployment?: boolean;
  roster: readonly RosterEntry[];
  enemies: readonly Deployment[];
  hero: HeroKind;
  terrain: TerrainKind;
  bonuses: ArmyBonuses;
  enemyScale: number;
  seed: number;
  runUpgrades?: Readonly<RunUpgradeStacks>;
  formation?: FormationId;
}
export interface Impact extends Point {
  id: number;
  source: number;
  target: number;
  at: number;
  created: number;
  originX: number;
  originY: number;
  damage: number;
  radius: number;
  kind: "arrow" | "spell" | "slash" | "volley";
  skill?: HeroKind;
  castId?: number;
  launchAt?: number;
  launched?: boolean;
  telegraphRadius?: number;
  maxTargets?: number;
  knockback?: number;
  controlSeconds?: number;
  team: Team;
  sessionId: string;
  createdTick: number;
  dueTick: number;
  upgradeId?: string;
  piercing?: boolean;
  aftershock?: boolean;
  projectilePath?: {
    endX: number;
    endY: number;
    travelled: number;
    hitIds: number[];
    maxTargets: number;
    secondaryMultiplier: number;
  };
}
export interface PresentationEvent extends Point {
  readonly type:
    | "hit"
    | "block"
    | "charge"
    | "brace"
    | "skill"
    | "slash"
    | "volley"
    | "spell"
    | "death";
  readonly eventId: string;
  readonly sessionId: string;
  readonly sequence: number;
  readonly tick: number;
  readonly time: number;
  readonly sourceId: number | null;
  readonly targetId: number | null;
  readonly position: Readonly<Point>;
  at: number;
  kind: PresentationEvent["type"];
  amount: number;
}
export type BattleEvent = PresentationEvent;
export interface BattleResult {
  recoveredRosterIds?: number[];
  regimentProgress?: {
    regimentId: string;
    level: number;
    killCount: number;
    kills: number;
    casualties: number;
    fromLevel: number;
    deployedMembers?: number;
    leaderDied?: boolean;
  }[];
  victory: boolean;
  reason: "victory" | "wipe" | "timeout" | "retired";
  deadRosterIds: number[];
  kills: number;
  casualties: number;
  seconds: number;
}
export interface StageDefinition {
  highlandId?: import("./data/highlands").HighlandId;
  id: number;
  chapter: string;
  name: string;
  terrain: TerrainKind;
  hint: string;
  enemies: Deployment[];
  enemyScale: number;
  reward: number;
  elite: boolean;
}
export type MetaKey = "vitality" | "weapons" | "logistics";
export interface Profile {
  points: number;
  upgrades: Record<MetaKey, number>;
  completedRuns: number;
}
export interface RunState {
  regiments?: import("./regiment-model").Regiment[];
  nextRegimentId?: number;
  legacyUnlockedSlots?: number[];
  rewardVersion?: "legacy" | "basic";
  route?: import("./regiment-model").CampaignRouteState;
  id: string;
  hero: HeroKind;
  selectedFormation: FormationId;
  stage: number;
  gold: number;
  roster: RosterEntry[];
  nextSoldierId: number;
  bonuses: ArmyBonuses;
  phase: "preparation" | "battle" | "result" | "reward" | "map";
  runUpgrades: RunUpgradeStacks;
  pendingOffer: RewardOffer | null;
  rewardHistory: RewardOffer[];
  rewardStartStage: number;
  result: (BattleResult & { gold: number; points: number }) | null;
  banked: boolean;
}
export interface ExpeditionSave {
  version: 7;
  profile: Profile;
  run: RunState | null;
}

export type SoldierVisualView = Readonly<
  Pick<
    Soldier,
    | "id"
    | "kind"
    | "team"
    | "hero"
    | "x"
    | "y"
    | "hp"
    | "heading"
    | "hitUntil"
    | "attackStarted"
    | "castUntil"
    | "deathAt"
    | "moving"
    | "state"
    | "visualTier"
    | "leader"
    | "regimentId"
  >
> & { readonly stats: Readonly<UnitStats> };
export interface BattleView {
  readonly projection: "battle-view";
  readonly sessionId: string;
  readonly tick: number;
  readonly setup: Readonly<
    Pick<BattleSetup, "terrain" | "world" | "highlandId"> &
      Partial<Pick<BattleSetup, "hero">>
  >;
  readonly time: number;
  readonly store: {
    readonly units: readonly SoldierVisualView[];
    readonly alive: readonly number[];
  };
  readonly combat: {
    readonly impacts: readonly Readonly<Impact>[];
    readonly events: readonly Readonly<PresentationEvent>[];
  };
}
import type { RewardOffer, RunUpgradeStacks } from "./run-upgrade-model";
