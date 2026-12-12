import { expect } from "vitest";
import type { BattleScene, Point, TerrainKind, UnitStats } from "../../src/battle-core/domain";
import type { ArmyBattleConfiguration, ArmyDeployment } from "../../src/idlearmy/battle/contracts";
import { ArmyBattle } from "../../src/idlearmy/battle/army-battle";
import { firstMovementConfiguration } from "../../src/idlearmy/battle/runtime";
import { coreUnitKind, initialFormation, type FormationKind } from "../../src/idlearmy/progression";

export type Form = Point & { kind?: FormationKind; count?: number; advanced?: boolean };

export function makeBattle(
  blue: readonly Form[], red: readonly Form[],
  { terrain = "plains", scene, configuration = firstMovementConfiguration, stationaryRed = false, profile, basePower, policies, seed }:
  { terrain?: TerrainKind; scene?: Omit<BattleScene, "hero">; configuration?: ArmyBattleConfiguration;
    stationaryRed?: boolean; profile?: (stats: Readonly<UnitStats>, side: 0 | 1) => Readonly<UnitStats>;
    basePower?: (side: 0 | 1) => number; policies?: Partial<import("../../src/idlearmy/battle/contracts").BattlePolicies>; seed?: number } = {},
) {
  const army = (id: string, forms: readonly Form[]): ArmyDeployment => {
    const formations = forms.map(({ kind = "infantry", count = 10, advanced = false }, i) => ({
      ...initialFormation(`line-${i}`, kind), soldierCount: count,
      tier: advanced ? "advanced" as const : "normal" as const,
    }));
    return { progress: { id, formations }, positions: Object.fromEntries(
      forms.map(({ x, y }, i) => [formations[i].id, { x, y }]),
    ) };
  };
  return new ArmyBattle({
    armies: [army("blue", blue), army("red", red)],
    scene: scene ?? { terrain }, configuration, seed,
    policies: { ...policies, unitProfile: (f, _, side, base = configuration.rules.unitProfiles[coreUnitKind(f.kind)]) => {
      const stats = stationaryRed && side === 1 ? { ...base, speed: 0 } : base;
      return { stats: profile ? profile(stats, side) : stats, basePower: basePower?.(side) ?? 1 };
    } },
  });
}

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const xy = ({ x, y }: Point): Point => ({ x, y });

export function assertPlayable(battle: ArmyBattle) {
  for (const u of battle.store.units) {
    if (u.hp <= 0) continue;
    if (!battle.terrain.isFree(u, u.stats.radius))
      throw new Error(`tick ${battle.tick}: unit ${u.id} disc (${u.x}, ${u.y}; r=${u.stats.radius}) is outside playable terrain`);
  }
}

export function tickTrace<T>(battle: ArmyBattle, ticks: number, read: () => T) {
  assertPlayable(battle);
  const rows = [{ tick: battle.tick, sample: read() }];
  for (let t = 0; t < ticks; t++) {
    battle.step();
    assertPlayable(battle);
    rows.push({ tick: battle.tick, sample: read() });
  }
  expect(battle.tick).toBe(rows[0].tick + ticks);
  return rows;
}
