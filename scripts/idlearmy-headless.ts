import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import process from "node:process";
import { runHeadless } from "../src/idlearmy/battle/headless";
import { parseBattleScenario } from "../src/idlearmy/battle/scenario";
import { sandboxScenario, sandboxScenarios, type SandboxScenario } from "../src/idlearmy/data/sandbox";

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) => {
    if (field instanceof Map || field instanceof Set) return [...field];
    if (field && typeof field === "object" && !Array.isArray(field))
      return Object.fromEntries(Object.entries(field).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    return field;
  });
}

const withoutIdentity = (value: object) => Object.fromEntries(
  Object.entries(value).filter(([key]) => key !== "eventId" && key !== "sessionId"),
);

try {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter(arg => arg !== "--"),
    options: {
      input: { type: "string" }, preset: { type: "string" },
      "max-ticks": { type: "string" }, "print-input": { type: "boolean" },
    },
  });
  if (values.input !== undefined && values.preset !== undefined)
    throw new Error("Choose --input or --preset");
  const preset = values.preset ?? "contact";
  if (!Object.hasOwn(sandboxScenarios, preset)) throw new Error("Unknown Sandbox preset");
  const scenario = parseBattleScenario(values.input === undefined
    ? sandboxScenario(preset as SandboxScenario)
    : JSON.parse(readFileSync(values.input === "-" ? 0 : values.input, "utf8").replace(/^\uFEFF/, "")));
  const maxTicks = values["max-ticks"];
  if (maxTicks !== undefined && !/^\d+$/.test(maxTicks)) throw new Error("Invalid maxTicks");
  if (values["print-input"]) {
    process.stdout.write(JSON.stringify(scenario, null, 2) + "\n");
  } else {
    const trace = createHash("sha256");
    const append = (frame: unknown) => trace.update(canonical(frame) + "\n");
    const summary = runHeadless(scenario, {
      maxTicks: maxTicks === undefined ? undefined : Number(maxTicks),
      onEvent: event => append({ event: withoutIdentity(event) }),
      onTick: battle => append({
        tick: battle.tick, time: battle.time, units: battle.store.units, squads: battle.squads,
        orders: battle.regimentalFormation.commands,
        impacts: battle.combat.impacts.map(withoutIdentity),
        alive: battle.store.alive, dead: battle.store.dead, result: battle.result,
      }),
    });
    const inputSha256 = createHash("sha256").update(canonical(scenario)).digest("hex");
    process.stdout.write(JSON.stringify({
      ...summary, inputSha256, battleSha256: trace.digest("hex"),
      environment: { runtime: process.version, platform: process.platform, arch: process.arch },
    }, null, 2) + "\n");
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
