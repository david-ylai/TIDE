/// <reference types="vite/client" />
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { BattleSimulation } from "../src/battle-core/simulation";
import { BattleEngine } from "../src/expedition/battle/engine";
import { troops } from "../src/expedition/data/balance";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { prototypeWorld } from "../src/idlearmy/data/prototype-terrain";

const files = import.meta.glob<string>("../src/{battle-core,idlearmy}/**/*.ts", {
  eager: true, query: "?raw", import: "default",
});
const sourceFiles = new Map(Object.entries(files).map(([path, source]) =>
  [path.slice(3), source],
));

function importPaths(path: string): string[] {
  const source = ts.createSourceFile(path, sourceFiles.get(path)!, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  function visit(node: ts.Node) {
    let value: ts.Node | undefined;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
      value = node.moduleSpecifier;
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      value = node.argument.literal;
    else if (ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      value = node.arguments[0];
      if (!value || !ts.isStringLiteralLike(value))
        throw new Error("Nonliteral dependency in " + path);
    }
    if (value && ts.isStringLiteralLike(value)) imports.push(value.text);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return imports;
}

function localGraph(entries: string[], allowed: (path: string) => boolean) {
  const visited = new Set<string>();
  function walk(name: string, chain: string[]) {
    expect(allowed(name), [...chain, name].join(" -> ")).toBe(true);
    if (visited.has(name)) return;
    visited.add(name);
    for (const specifier of importPaths(name)) {
      if (specifier === "rbush" || specifier.endsWith(".css")) continue;
      expect(specifier, name).toMatch(/^\./);
      const resolved = new URL(specifier.replace(/\.js$/, ""), "file:///" + name).pathname.slice(1);
      const target = [resolved + ".ts", resolved + "/index.ts"].find((file) => sourceFiles.has(file));
      if (!target) throw new Error([...chain, name, resolved].join(" -> "));
      walk(target, [...chain, name]);
    }
  }
  for (const entry of entries) walk(entry, []);
  return visited;
}

function expeditionBattle() {
  return new BattleEngine({
    roster: Array.from({ length: 12 }, (_, id) => ({
      id, kind: "infantry" as const, wounded: false,
    })),
    enemies: [{ kind: "infantry", count: 12 }],
    hero: "warrior",
    terrain: "plains",
    bonuses: { health: 0, damage: 0, income: 0 },
    enemyScale: 0.75,
    seed: 502,
  });
}

function finish(battle: BattleEngine | ArmyBattle) {
  for (let tick = 0; !battle.result && tick < 700; tick++) battle.step();
  expect(battle.result).not.toBeNull();
  return {
    result: battle.result,
    damage: battle.statistics.damage,
    alive: [...battle.store.alive],
    units: battle.store.units.map(({ id, x, y, hp, state }) => [id, x, y, hp, state]),
  };
}

describe("R002 version boundaries", () => {
  it("keeps every core file and the entire V4 tree free of V3.1 imports", () => {
    const list = (dir: string) => [...sourceFiles.keys()].filter((file) => file.startsWith(dir + "/"));
    const core = localGraph(list("src/battle-core"), (path) => path.startsWith("src/battle-core/"));
    const v4 = localGraph(list("src/idlearmy"), (path) =>
      path.startsWith("src/idlearmy/") || path.startsWith("src/battle-core/"),
    );
    expect(core.has("src/battle-core/simulation.ts")).toBe(true);
    expect(v4.has("src/battle-core/combat.ts")).toBe(true);
  });

  it("executes both versions headlessly on the same fixed-step simulation", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    expect(typeof HTMLCanvasElement).toBe("undefined");
    const v3 = expeditionBattle();
    const v4 = new ArmyBattle(sandboxSetup("contact"));
    for (const battle of [v3, v4]) {
      expect(battle.step).toBe(BattleSimulation.prototype.step);
      expect(finish(battle).damage).toBeGreaterThan(0);
      expect(battle.store.dead.some((n) => n > 0)).toBe(true);
    }
  });

  it("R007 keeps browser globals and renderer dependencies out of the headless entry graph", () => {
    const graph = localGraph(
      ["src/idlearmy/battle/army-battle.ts", "src/battle-core/clock.ts"],
      (path) => path.startsWith("src/battle-core/") ||
        path.startsWith("src/idlearmy/battle/") ||
        path.startsWith("src/idlearmy/data/") || path === "src/idlearmy/progression.ts",
    );
    const browserNames = new Set([
      "document", "window", "navigator", "HTMLCanvasElement", "CanvasRenderingContext2D",
      "OffscreenCanvas", "OffscreenCanvasRenderingContext2D", "WebGLRenderingContext",
      "WebGL2RenderingContext", "requestAnimationFrame", "Image", "ImageBitmap",
    ]);
    for (const path of graph) {
      expect(importPaths(path).some((specifier) => specifier.endsWith(".css")), path).toBe(false);
      const file = ts.createSourceFile(path, sourceFiles.get(path)!, ts.ScriptTarget.Latest, true);
      function visit(node: ts.Node) {
        if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) {
          if (browserNames.has(node.text)) throw new Error(`Browser dependency ${node.text} in ${path}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(file);
    }
  });

  it("does not change V4 combat when V3.1 unit settings change", () => {
    const baseline = finish(new ArmyBattle(sandboxSetup("contact")));
    const original = troops.infantry.hp;
    try {
      const originalV3Hp = expeditionBattle().store.units[0].stats.hp;
      troops.infantry.hp += 101;
      expect(expeditionBattle().store.units[0].stats.hp).not.toBe(originalV3Hp);
      expect(finish(new ArmyBattle(sandboxSetup("contact")))).toEqual(baseline);
    } finally {
      troops.infantry.hp = original;
    }
  });

  it("exposes live, frozen units, world and events without mutable references", () => {
    const setup = sandboxSetup("contact");
    const world = { ...prototypeWorld };
    const battle = new ArmyBattle({ ...setup, scene: { ...setup.scene, world } });
    const { view } = battle;
    const [first] = view.store.units;
    const real = battle.store.require(first.id);
    expect(first.role).toBe("officer");
    expect(first.armyId).toBe("blue");
    expect(first.formationId).toBe("line");
    expect(Reflect.set(first, "hp", 0)).toBe(false);
    expect(Reflect.set(first, "x", 100)).toBe(false);
    expect(Reflect.set(first, "state", "dead")).toBe(false);
    expect(Reflect.set(first.stats, "hp", 1)).toBe(false);
    expect(Reflect.set(view.store.units, "0", {})).toBe(false);
    expect(Reflect.set(view.store.alive, "0", 0)).toBe(false);
    expect(Reflect.set(view.setup.world!, "width", 1)).toBe(false);
    world.width = 2;
    expect(view.setup.world!.width).toBe(prototypeWorld.width);
    expect(first.hp).toBe(real.hp);
    battle.step();
    expect(view.tick).toBe(1);
    expect(view.store.units[0]).toBe(first);
    expect(first.y).toBe(real.y);
    for (let i = 0; i < 500 && !view.events.some((e) => e.type === "damage"); i++)
      battle.step();
    const event = view.events.find((e) => e.type === "damage");
    expect(event).toBeDefined();
    expect(Reflect.set(view.events, "0", {})).toBe(false);
    expect(Reflect.set(event!, "amount", 0)).toBe(false);
    expect(Reflect.set(event!.position, "x", 0)).toBe(false);
    expect(Reflect.set(event!.observation!, "damage", 0)).toBe(false);
    expect(Reflect.set(event!.observation!.source, "hp", 0)).toBe(false);
  });
});
