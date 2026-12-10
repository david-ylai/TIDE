import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import process from "node:process";
import { runHeadless } from "../src/idlearmy/battle/headless";
import { parseBattleScenario } from "../src/idlearmy/battle/scenario";
import { sandboxScenario, sandboxScenarios, type SandboxScenario } from "../src/idlearmy/data/sandbox";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { battleProgram, canonicalBattleData as canonical, compareReplayProgram } from "../src/idlearmy/battle/reproduction";
import type { GameplayEvent } from "../src/battle-core/events";
import type { ArmyBattle } from "../src/idlearmy/battle/army-battle";

const withoutIdentity = (value: object) => Object.fromEntries(
  Object.entries(value).filter(([key]) => key !== "eventId" && key !== "sessionId"),
);
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const read = (path: string): unknown => JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8").replace(/^\uFEFF/, ""));
const problem = (error: unknown) => error instanceof Error ? error.message : String(error);

function execute(value: unknown, mode: "fast" | "trace", tickLimit?: number) {
  const record = value && typeof value === "object" && "input" in value ? value : undefined;
  const reproduction = record ? compareReplayProgram("program" in record ? record.program : undefined, battleProgram) : undefined;
  const scenario = parseBattleScenario(record ? record.input : value);
  const { configuration, strategyVersion } = sandboxConfiguration(scenario.configurationVersion, scenario.rulesVersion);
  const content = canonical(configuration);
  if (record && "configurationContent" in record && record.configurationContent !== content)
    throw new Error("Replay configuration content mismatch");
  if (record && "strategyVersion" in record && record.strategyVersion !== strategyVersion)
    throw new Error("Replay strategy version mismatch");
  const observed = record && "observedTick" in record ? record.observedTick : undefined;
  if (observed !== undefined && (typeof observed !== "number" || !Number.isSafeInteger(observed) || observed < 0))
    throw new Error("Invalid replay observed tick");
  const trace = mode === "trace" ? createHash("sha256") : undefined;
  const append = (frame: unknown) => trace?.update(canonical(frame) + "\n");
  const summary = runHeadless(scenario, {
    maxTicks: tickLimit ?? observed,
    applyCommandsAtFinalTick: observed !== undefined && (tickLimit ?? observed) === observed,
    ...(trace ? {
      onEvent: (event: GameplayEvent) => append({ event: withoutIdentity(event) }),
      onTick: (battle: ArmyBattle) => append({
        tick: battle.tick, time: battle.time, units: battle.store.units, squads: battle.squads,
        orders: battle.regimentalFormation.commands, impacts: battle.combat.impacts.map(withoutIdentity),
        alive: battle.store.alive, dead: battle.store.dead, result: battle.result,
      }),
    } : {}),
  });
  if (record && "rngVersion" in record && record.rngVersion !== summary.rngVersion)
    throw new Error("Replay RNG algorithm version mismatch");
  const { commands, ...battle } = summary;
  return {
    ...summary, mode, program: battleProgram, strategyVersion, ...(reproduction ? { reproduction } : {}),
    scenarioVersion: scenario.schemaVersion, seed: scenario.seed,
    configurationSha256: sha(content), inputSha256: sha(canonical(scenario)),
    summarySha256: sha(canonical({ ...battle, rejectedCommands: commands.rejected })),
    ...(trace ? { battleSha256: trace.digest("hex") } : {}),
    environment: { runtime: process.version, platform: process.platform, arch: process.arch },
  };
}

try {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter(arg => arg !== "--"),
    options: {
      input: { type: "string" }, preset: { type: "string" },
      "max-ticks": { type: "string" }, "print-input": { type: "boolean" },
      trace: { type: "boolean" }, batch: { type: "string" }, seeds: { type: "string" },
    },
  });
  if ([values.input, values.preset, values.batch].filter(value => value !== undefined).length > 1)
    throw new Error("Choose --input, --preset, or --batch");
  const preset = values.preset ?? "contact";
  if (!Object.hasOwn(sandboxScenarios, preset)) throw new Error("Unknown Sandbox preset");
  const maxTicks = values["max-ticks"];
  if (maxTicks !== undefined && !/^\d+$/.test(maxTicks)) throw new Error("Invalid maxTicks");
  const start = values.batch ? read(values.batch) : values.input ? read(values.input) : sandboxScenario(preset as SandboxScenario);
  if (values.batch && (!Array.isArray(start) || start.length === 0 || start.length > 64 || values.seeds))
    throw new Error("--batch expects 1–64 JSON inputs; specify seed in each input");
  const run = (value: unknown) => execute(value, values.trace ? "trace" : "fast", maxTicks === undefined ? undefined : Number(maxTicks));
  if (values["print-input"]) {
    if (values.batch || values.seeds) throw new Error("--print-input only accepts one input");
    process.stdout.write(JSON.stringify(parseBattleScenario(start), null, 2) + "\n");
  } else if (values.batch || values.seeds) {
    const seeds = values.seeds?.split(",");
    if (seeds && (seeds.length > 64 || seeds.some(seed => !/^\d+$/.test(seed))))
      throw new Error("--seeds expects 1–64 comma-separated uint32 values");
    if (seeds && start && typeof start === "object" && "input" in start)
      throw new Error("--seeds cannot override a captured replay");
    const inputs = seeds ? seeds.map(seed => ({ ...parseBattleScenario(start), seed: Number(seed) })) : start as unknown[];
    const results = inputs.map((input, index) => {
      const started = performance.now();
      try {
        const report = run(input);
        return { index, elapsedMs: performance.now() - started, report };
      } catch (error) {
        process.exitCode = 1;
        return { index, error: problem(error) };
      }
    });
    process.stdout.write(JSON.stringify({ program: battleProgram, results }, null, 2) + "\n");
  } else {
    process.stdout.write(JSON.stringify(run(start), null, 2) + "\n");
  }
} catch (error) {
  process.stderr.write(`${problem(error)}\n`);
  process.exitCode = 1;
}
