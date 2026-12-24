import {
  unitKinds,
  type Point,
  type Squad,
  type Team,
} from "../../battle-core/domain";
import type { SoldierStore } from "../../battle-core/soldier-store";
import type { BattleTerrain } from "../../battle-core/terrain";
import type { BattleKernel } from "../../battle-core/kernel";
import { BattleFormation, type BattleSoldier } from "./formation";
import type { ArmyBattleConfiguration, ArmyBattleSetup, UnitRole } from "./contracts";
import { validateUnitProfile } from "./validation";
import { coreUnitKind, formationMeleeStyle } from "../progression";
import { normalFormationGeometry } from "./formation-geometry";

export interface BattleArmy {
  readonly id: string;
  readonly side: Team;
  readonly formations: readonly BattleFormation[];
}

export function deployArmies(
  setup: ArmyBattleSetup,
  store: SoldierStore,
  terrain: BattleTerrain,
  configuration: ArmyBattleConfiguration,
  kernel: BattleKernel,
) {
  const rules = configuration.limits;
  const unitCount = setup.armies.flatMap(a => a.progress.formations)
    .reduce((sum, f) => sum + f.soldierCount + 1, 0);
  if (unitCount > configuration.rules.balance.capacity * 2 + 1)
    throw new Error("Technical soldier capacity exceeded");
  const squads: Squad[] = [];
  const armyIds = new Set<string>();
  const build = (side: Team): BattleArmy => {
    const { progress, positions, holds } = setup.armies[side];
    if(holds && Object.keys(holds).some(id=>!progress.formations.some(f=>f.id===id)))
      throw new Error("Hold must refer to a deployed formation");
    if (!progress.id.trim() || armyIds.has(progress.id))
      throw new Error("Army IDs must be nonempty and distinct");
    armyIds.add(progress.id);
    if (side === 0 && progress.formations.length > rules.playerFormationLimit)
      throw new Error("Player formation limit exceeded");
    const ids = new Set<string>();
    // Unique legal centres give the two armies the same front-to-back
    // schedule, independent of roster order, labels or generated line IDs.
    const stable = configuration.rules.soldierAI?.coordinatedPursuit;
    const roster = [...progress.formations];
    if (stable) roster.sort((a, b) => {
      const p = positions[a.id], q = positions[b.id];
      if (!p || !q) return 0; // Invalid deployments are rejected below.
      return (side === 0 ? p.y - q.y : q.y - p.y) || p.x - q.x;
    });
    const formations = roster.map((input) => {
      const formation = Object.freeze({ ...input });
      const kind = coreUnitKind(formation.kind);
      const style = formationMeleeStyle(formation.kind);
      const behavior = style && configuration.rules.meleeBehaviors?.[style];
      const limits =
        Object.hasOwn(rules.tiers, formation.tier) &&
        rules.tiers[formation.tier];
      const point = Object.hasOwn(positions, formation.id)
        ? positions[formation.id]
        : undefined;
      if (
        !limits ||
        !formation.id.trim() ||
        ids.has(formation.id) ||
        !unitKinds.includes(kind) || formation.kind === "shield" && !behavior ||
        formation.kind === "swordsman" && !configuration.unitCatalog ||
        !Number.isInteger(formation.level) ||
        formation.level < 1 ||
        formation.level > limits.levelLimit ||
        !Number.isInteger(formation.soldierCount) ||
        formation.soldierCount < rules.initialSoldiers ||
        formation.soldierCount > limits.soldierLimit ||
        !point ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y)
      )
        throw new Error(`Invalid formation or deployment: ${formation.id}`);
      ids.add(formation.id);
      const holdRadius=holds?.[formation.id];
      if (holdRadius!==undefined && (!configuration.rules.terrainMarch || !Number.isFinite(holdRadius) || holdRadius<=0 ||
          holdRadius>Math.min(terrain.world.width,terrain.world.height)/4))
        throw new Error(`Invalid defensive area: ${formation.id}`);

      // Existing movement addresses simulation groups by ID. One group per V4 formation.
      const squad: Squad = {
        id: squads.length,
        regimentId: `idlearmy-${squads.length}`,
        team: side,
        kind,
        ...(behavior ? { meleeStyle: style } : {}),
        x: point.x,
        y: point.y,
        members: [],
        reformAt: 0,
        formation: "standard",
        ...(holdRadius===undefined?{}:{holdArea:{center:{...point},radius:holdRadius}}),
      };
      const catalogId = formation.kind === "infantry" ? "swordsman" : formation.kind;
      const base = configuration.unitCatalog?.[catalogId]?.stats ?? configuration.rules.unitProfiles[kind];
      const baseStats = behavior?.range === undefined ? base : { ...base, range: behavior.range };
      const member = setup.policies.unitProfile(formation, "soldier", side, baseStats);
      const officer = setup.policies.unitProfile(formation, "officer", side, baseStats);
      validateUnitProfile(member.stats, member.basePower);
      validateUnitProfile(officer.stats, officer.basePower);
      const count = formation.soldierCount + 1;
      const { columns, pitch } = normalFormationGeometry(count, Math.max(member.stats.radius, officer.stats.radius));
      const slots: Point[] = [];
      for (let i = 0; i < count; i++) {
        const column = i % columns,
          row = Math.floor(i / columns);
        const rowSize = Math.min(columns, count - row * columns);
        slots.push({
          x: (column - (rowSize - 1) / 2) * pitch,
          y: row * pitch * (side === 0 ? 1 : -1),
        });
      }
      // The officer starts centrally in the front rank without sharing a slot.
      const front = slots
        .slice(0, columns)
        .sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
      slots.splice(0, columns, ...front);
      squad.deploymentSlots = slots;
      const spawn = (slot: Point, role: UnitRole): BattleSoldier => {
        const { stats, basePower } = role === "officer" ? officer : member;
        const location = { x: point.x + slot.x, y: point.y + slot.y };
        if (holdRadius!==undefined && Math.hypot(slot.x,slot.y)+stats.radius>holdRadius)
          throw new Error(`Defensive area too small: ${formation.id}`);
        if (!terrain.isFree(location, stats.radius))
          throw new Error(`Blocked formation deployment: ${formation.id}`);
        const unit = store.add(kind, side, location.x, location.y, {
          stats,
        });
        unit.squad = squad.id;
        unit.regimentId = squad.regimentId;
        unit.leader = role === "officer";
        if (formation.trialQuality !== undefined) unit.visualTier = formation.trialQuality;
        if (configuration.rules.rangedLine && kind === "archer" && terrain.highland &&
            terrain.elevation(location) >= terrain.highland.height * .95)
          unit.garrison = { regimentId: squad.regimentId!, home: location };
        if (behavior) unit.meleeStyle = style;
        squad.members.push(unit.id);
        return Object.assign(unit, {
          ...(configuration.unitCatalog ? {archetypeId:catalogId} : {}),
          armyId: progress.id,
          formationId: formation.id,
          role,
          basePower,
        });
      };
      const leader = spawn(slots[0], "officer");
      const soldiers = Object.freeze(
        slots.slice(1).map((slot) => spawn(slot, "soldier")),
      );
      kernel.formationSlots.assignSlots(squad, store);
      squads.push(squad);
      return new BattleFormation(formation, leader, soldiers, squad);
    });
    // Keep the public roster in caller order for UI, skills and reports.
    if (stable) {
      const order = new Map(progress.formations.map((f,i) => [f.id,i]));
      formations.sort((a,b) => order.get(a.progress.id)! - order.get(b.progress.id)!);
    }
    return Object.freeze({
      id: progress.id,
      side,
      formations: Object.freeze(formations),
    });
  };
  const armies = Object.freeze([build(0), build(1)] as const);
  assertNoOverlap(store.units, kernel);
  return { squads, armies };
}

function assertNoOverlap(units: SoldierStore["units"], kernel: BattleKernel): void {
  const index = new kernel.spatialIndex.SpatialIndex();
  index.rebuild(units);
  const near: (typeof units)[number][] = [];
  for (const unit of units)
    for (const side of [0, 1] as const)
      for (const other of index.nearby(
        unit.x,
        unit.y,
        unit.stats.radius,
        side,
        near,
      ))
        if (
          other.id > unit.id &&
          Math.hypot(other.x - unit.x, other.y - unit.y) <
            unit.stats.radius + other.stats.radius
        )
          throw new Error("Overlapping formation deployment");
}
