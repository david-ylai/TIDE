import type { FormationId, HeroKind, TerrainKind, UnitKind } from "../battle-core/domain";
export * from "../battle-core/domain";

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
import type { RewardOffer, RunUpgradeStacks } from "./run-upgrade-model";
