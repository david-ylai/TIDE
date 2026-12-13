import type { ArmyDeployment, ArmySkillOrder, ArmyBattleSetup } from "./contracts";
import type { FormationProgress } from "../progression";
import { unitKinds, type Point, type Rect } from "../../battle-core/domain";
import { sandboxConfiguration } from "../data/sandbox-configurations";
import { validateScene } from "./validation";

export type ScenarioAction =
  | { readonly type: "testBlockers"; readonly obstacles: readonly Rect[] }
  | ({ readonly type: "skill" } & ArmySkillOrder)
  | { readonly type: "officerDown"; readonly armyId: string; readonly formationId: string };
export type ScenarioCommand = ScenarioAction & { readonly tick: number; readonly expectedAccepted?: boolean };

export interface BattleScenario {
  readonly schemaVersion: 1;
  readonly configurationVersion: string;
  readonly rulesVersion: string;
  readonly seed: number;
  readonly armies: readonly [ArmyDeployment, ArmyDeployment];
  readonly scene: ArmyBattleSetup["scene"];
  readonly commands?: readonly ScenarioCommand[];
}

function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid ${path}: expected object`);
  return value as Record<string, unknown>;
}

function name(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Invalid ${path}`);
  return value;
}

function finite(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Invalid ${path}`);
  return value;
}

function integer(value: unknown, path: string, max = Number.MAX_SAFE_INTEGER): number {
  const n = finite(value, path);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new Error(`Invalid ${path}`);
  return n;
}

function point(value: unknown, path: string): Point {
  const p = object(value, path);
  return { x: finite(p.x, `${path}.x`), y: finite(p.y, `${path}.y`) };
}

function readArmy(value: unknown, side: number, shield: boolean, swordsman: boolean): ArmyDeployment {
  const { progress, positions, holds } = object(value, `armies[${side}]`);
  const army = object(progress, "progress");
  if (!Array.isArray(army.formations)) throw new Error("Invalid formations");
  const formations = army.formations.map((entry): FormationProgress => {
    const f = object(entry, "formation"), { kind, tier } = f;
    if ((!unitKinds.some(known => known === kind) && !(shield && kind === "shield") && !(swordsman && kind === "swordsman")) ||
      (tier !== "normal" && tier !== "advanced"))
      throw new Error("Invalid formation kind or tier");
    return {
      id: name(f.id, "formation.id"), kind: kind as FormationProgress["kind"], tier,
      level: integer(f.level, "formation.level"), soldierCount: integer(f.soldierCount, "formation.soldierCount"),
    };
  });
  const slots = object(positions, "positions");
  const ids = new Set(formations.map(f => f.id));
  if (ids.size !== formations.length || Object.keys(slots).length !== ids.size ||
      ![...ids].every(id => Object.hasOwn(slots, id)))
    throw new Error("Positions must match distinct formation IDs");
  return {
    progress: { id: name(army.id, "army.id"), formations },
    positions: Object.fromEntries(Object.entries(slots).map(([id, p]) => [id, point(p, `positions.${id}`)])),
    ...(holds===undefined?{}:{holds:Object.fromEntries(Object.entries(object(holds,"holds")).map(([id,r])=>{
      if(!ids.has(id)) throw new Error("Hold must refer to a deployed formation");
      return [id,finite(r,`holds.${id}`)];
    }))}),
  };
}

function readScene(value: unknown, setup: ReturnType<typeof sandboxConfiguration>): BattleScenario["scene"] {
  const { terrain, highlandId, world } = object(value, "scene");
  const rules = setup.configuration.rules;
  if (typeof terrain !== "string" || !Object.hasOwn(rules.terrains, terrain))
    throw new Error("Unknown terrain");
  if (highlandId !== undefined &&
      (typeof highlandId !== "string" || !Object.hasOwn(rules.highlands, highlandId)))
    throw new Error("Unknown highland");
  let geometry: BattleScenario["scene"]["world"];
  if (world !== undefined) {
    const w = object(world, "world");
    geometry = {
      width: finite(w.width, "world.width"), height: finite(w.height, "world.height"),
      frontY: finite(w.frontY, "world.frontY"), friendlyOriginY: finite(w.friendlyOriginY, "world.friendlyOriginY"),
      enemyFrontY: finite(w.enemyFrontY, "world.enemyFrontY"), maxZoom: finite(w.maxZoom, "world.maxZoom"),
    };
  }
  const scene = {
    terrain: terrain as BattleScenario["scene"]["terrain"],
    ...(highlandId !== undefined ? { highlandId: highlandId as BattleScenario["scene"]["highlandId"] } : {}),
    ...(geometry ? { world: geometry } : {}),
  };
  validateScene(scene, rules);
  return scene;
}

export function parseBattleScenario(value: unknown): BattleScenario {
  const raw = object(value, "scenario");
  if (raw.schemaVersion !== 1) throw new Error("Unsupported scenario schema version");
  const configurationVersion = name(raw.configurationVersion, "configurationVersion");
  const rulesVersion = name(raw.rulesVersion, "rulesVersion");
  const setup = sandboxConfiguration(configurationVersion, rulesVersion);
  const seed = integer(raw.seed, "seed", 0xffff_ffff);
  if (!Array.isArray(raw.armies) || raw.armies.length !== 2)
    throw new Error("Scenario requires two armies");
  const shield = !!setup.configuration.rules.meleeBehaviors?.shield;
  const swordsman = !!setup.configuration.unitCatalog?.swordsman;
  const armies = [readArmy(raw.armies[0], 0, shield, swordsman), readArmy(raw.armies[1], 1, shield, swordsman)] as const;
  const scene = readScene(raw.scene, setup);
  const commands: ScenarioCommand[] = [];
  if (raw.commands !== undefined && !Array.isArray(raw.commands)) throw new Error("Invalid commands");
  const lastTick = setup.configuration.limits.battleSeconds * setup.configuration.rules.balance.hz - 1;
  for (const input of raw.commands ?? []) {
    const c = object(input, "command");
    const tick = integer(c.tick, "command.tick", lastTick);
    if (c.expectedAccepted !== undefined && typeof c.expectedAccepted !== "boolean")
      throw new Error("Invalid command.expectedAccepted");
    const timing = { tick, ...(c.expectedAccepted === undefined ? {} : { expectedAccepted: c.expectedAccepted }) };
    if (tick < (commands.at(-1)?.tick ?? 0)) throw new Error("Commands must be sorted by tick");
    if (c.type === "testBlockers") {
      if (!setup.configuration.movement?.traversal?.passage || !Array.isArray(c.obstacles) || c.obstacles.length > 8)
        throw new Error("Unsupported test blocker command");
      const obstacles = c.obstacles.map((entry, i) => {
        const r = object(entry, `obstacles[${i}]`);
        return {
          ...point(r, `obstacles[${i}]`), width: finite(r.width, "obstacle.width"), height: finite(r.height, "obstacle.height"),
        };
      });
      commands.push({ ...timing, type: "testBlockers", obstacles });
      continue;
    }
    const armyId = name(c.armyId, "command.armyId");
    const army = armies.find(a => a.progress.id === armyId);
    if (!army) throw new Error("Unknown army in command");
    if (c.type === "skill") {
      const skillId = name(c.skillId, "command.skillId");
      if (!setup.configuration.skills || !Object.hasOwn(setup.configuration.skills, skillId))
        throw new Error("Unknown skill in command");
      commands.push({ ...timing, type: "skill", armyId, skillId,
        ...(c.target === undefined ? {} : { target: point(c.target, "command.target") }) });
    } else if (c.type === "officerDown") {
      const formationId = name(c.formationId, "command.formationId");
      if (!army.progress.formations.some(f => f.id === formationId))
        throw new Error("Unknown formation in command");
      commands.push({ ...timing, type: "officerDown", armyId, formationId });
    } else throw new Error("Unknown command");
  }
  return { schemaVersion: 1, configurationVersion, rulesVersion, seed, armies, scene, commands };
}

export function scenarioSetup(scenario: BattleScenario): ArmyBattleSetup {
  const { configuration, policies } = sandboxConfiguration(scenario.configurationVersion, scenario.rulesVersion);
  return { configuration, policies, armies: scenario.armies, scene: scenario.scene, seed: scenario.seed };
}
