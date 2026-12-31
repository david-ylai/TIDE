import type { GameplayEvent } from "./events";
import type { MeleeStyleId } from "./melee-behavior";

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
  readonly archetypeId?: string;
  meleeStyle?: MeleeStyleId;
  armyId?: string;
  formationId?: string;
  role?: "officer" | "soldier";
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
  supportForward?: Point;
  attackSupportForward?: Point;
  cooldown: number;
  hitUntil: number;
  deathAt: number;
  moving: boolean;
  movementIntent: MovementIntent;
  readonly state: SoldierState;
  chargeDistance: number;
  chargeReadyAt: number;
  chargeHeading?: number;
  chargeTurn?: number;
  chargeAxis?: number;
  chargeStoppedSeconds?: number;
  chargeArmed?: boolean;
  chargeSpent?: boolean;
  chargeRound?: number;
  chargeGoal?: Point & { approach?: Point };
  coast?: { heading: number; remaining: number; total: number; until?: number };
  coastingStep?: boolean;
  followThrough?: { first: number; heading: number; until: number; attackId?: number; remaining: number };
  preparingPike?: boolean;
  screenLost?: boolean;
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
  walkDistance?: number;
  bowTrail?: { points: Point[]; quiet: number; stalled?: number; gap?: Point & { until: number; enemy: number } };
  armedFront?: number;
  mountedTurn?: {
    squad: number; bearing: number; previous?: number; side?: number; active?: boolean; rearWing?: boolean;
    trail?: Point[];
    diverging?: { id: number; distance: number; correcting?: boolean };
    approach?: { id: number; aim: number; left: number };
    resumeRun?: boolean;
    vacantSlot?: boolean; redirected?: boolean; slotAdjusted?: boolean; previousSlotAdjustment?: boolean;
    recovery?: { x: number; y: number; count: number; idle: number; remaining: number };
    orderTicks?: number; returning?: boolean; continuing?: boolean; corrected?: boolean;
  };
  movementWait?: "turn" | "body" | "terrain";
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
  holdArea?: { readonly center: Point; readonly radius: number };
  meleeStyle?: MeleeStyleId;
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

export interface Impact extends Point {
  id: number;
  attackId?: number;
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

export type SoldierVisualView = Readonly<
  Pick<
    Soldier,
    | "id"
    | "kind"
    | "meleeStyle"
    | "chargeArmed"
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
    | "walkDistance"
    | "state"
    | "visualTier"
    | "leader"
    | "regimentId"
  >
> & {
  readonly stats: Readonly<UnitStats>;
  readonly armyId?: string;
  readonly formationId?: string;
};
export type BattleUnitView = SoldierVisualView & {
  readonly archetypeId?: string;
  readonly role: "officer" | "soldier" | "hero";
};
export type BattleImpactView = Readonly<Omit<Impact, "projectilePath">> & {
  readonly projectilePath?: never;
};
export interface BattleView {
  readonly projection: "battle-view";
  readonly sessionId: string;
  readonly tick: number;
  readonly setup: BattleScene;
  readonly events: readonly GameplayEvent[];
  readonly readEvents?: (cursor?: import("./event-window").BattleEventCursor, limit?: number) => import("./event-window").BattleEventPage;
  readonly time: number;
  readonly store: {
    readonly units: readonly BattleUnitView[];
    readonly alive: readonly number[];
  };
  readonly combat: {
    readonly impacts: readonly BattleImpactView[];
    readonly events: readonly Readonly<PresentationEvent>[];
  };
}


export interface BattlefieldGeometry {
  width: number;
  height: number;
  frontY: number;
  friendlyOriginY: number;
  enemyFrontY: number;
  maxZoom: number;
}

export type HighlandId = "single-rear" | "twin-rear" | "narrow-rear";
export type BattleHighlandId = HighlandId | "single-front";
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface HighlandDefinition {
  id: BattleHighlandId;
  name: string;
  platform: Rect;
  height: number;
  wallHeight: number;
  walls: Rect[];
  ramps: (Rect & { entry: Point; exit: Point })[];
  rangeBonus: number;
  cover: number;
  rampSpeed: number;
  hint: string;
}

export interface TerrainZone {
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  range: number;
  rangeBonus?: number;
  charge: boolean;
}
export interface Obstacle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BattleScene {
  readonly terrain: TerrainKind;
  readonly world?: Readonly<BattlefieldGeometry>;
  readonly highlandId?: BattleHighlandId;
  readonly hero?: HeroKind;
}
