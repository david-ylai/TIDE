import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { performance } from "node:perf_hooks";
import {
  battleSetup,
  newProgress,
  newRun,
  recruit,
} from "../src/expedition/campaign/progress";
import { BattleEngine } from "../src/expedition/battle/engine";
import { stages } from "../src/expedition/data/campaign";
import { formations } from "../src/expedition/data/formations";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import type { FormationId, UnitKind } from "../src/expedition/model";
import {
  flowCases,
  flowChecks,
  flowMixes,
  flowSample,
  formationGeometry,
  type FlowRun,
} from "./flow-metrics";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const formation = arg("formation", "standard") as FormationId;
const probe = Number(arg("probe", "0"));
const mixes = arg("mix", "std");
if (
  !Object.hasOwn(formations, formation) ||
  !Object.hasOwn(flowMixes, mixes) ||
  !Number.isFinite(probe) ||
  probe < 0
)
  throw new Error("Invalid diagnosis arguments");

function diagnose(input: {
  id: number;
  n: number;
  stage: number;
  mix: string;
}): FlowRun {
  if (
    !Number.isSafeInteger(input.n) ||
    input.n < 0 ||
    input.n + 40 > B.armyCap ||
    !Number.isSafeInteger(input.stage) ||
    input.stage < 1 ||
    input.stage > stages.length
  )
    throw new Error("Invalid soldier count or stage");
  const start = performance.now();
  const progress = newProgress();
  progress.run = newRun(progress.profile, "warrior", "diagnose-flow");
  const run = progress.run;
  run.gold = 1e9;
  const starters = run.roster.length;
  // Match the supplied script: --n is additional recruits, not total including the 40 starters.
  for (const [kind, share] of Object.entries(flowMixes[input.mix])) {
    let need = Math.round(input.n * share!);
    while (need > 0 && run.roster.length < input.n + starters) {
      const count = Math.min(
        need,
        B.maxRecruitBatch,
        input.n + starters - run.roster.length,
      );
      if (!recruit(run, kind as UnitKind, count))
        throw new Error("Diagnostic recruitment failed");
      need -= count;
    }
  }
  run.stage = input.stage - 1;
  run.selectedFormation = formation;
  const engine = new BattleEngine(battleSetup(run));
  const opening = {
    soldiers: run.roster.length,
    geometry: formationGeometry(engine, 0),
  };
  const initialCounts: Partial<Record<UnitKind, number>> = {};
  for (const unit of engine.store.units)
    if (unit.team === 0 && !unit.hero)
      initialCounts[unit.kind] = (initialCounts[unit.kind] ?? 0) + 1;
  const damage: Partial<Record<string, number>> = {};
  engine.events.subscribe((event) => {
    if (
      event.type !== "damage" ||
      !event.observation ||
      event.observation.source.hero
    )
      return;
    const source = event.observation.source;
    const key = `${source.team}:${source.kind}`;
    damage[key] = (damage[key] ?? 0) + event.amount;
  });
  const samples: FlowRun["samples"] = [];
  let stallWindows = 0;
  let previousAlive = engine.store.alive[0] + engine.store.alive[1];
  while (!engine.result && engine.time < (probe || 190)) {
    engine.step();
    if (engine.tick % (B.hz * 5)) continue;
    const alive = engine.store.alive[0] + engine.store.alive[1];
    const deaths = previousAlive - alive;
    if (deaths < 2 && engine.store.alive[0] > 20 && engine.store.alive[1] > 20)
      stallWindows++;
    previousAlive = alive;
    samples.push({
      time: engine.time,
      sides: [flowSample(engine, 0), flowSample(engine, 1)],
      deaths,
    });
  }
  const perSoldierDamage = Object.fromEntries(
    Object.entries(initialCounts).map(([kind, count]) => [
      kind,
      (damage[`0:${kind}`] ?? 0) / count!,
    ]),
  ) as FlowRun["perSoldierDamage"];
  const output: FlowRun = {
    id: input.id,
    input: { ...input, formation },
    opening,
    result: {
      seconds: engine.time,
      victory: engine.result?.victory,
      reason: engine.result?.reason,
      alive: [...engine.store.alive],
      stallWindows,
    },
    samples,
    damage,
    perSoldierDamage,
    realSeconds: (performance.now() - start) / 1000,
  };
  console.log(
    `scenario=${input.id} soldiers=${opening.soldiers} stage=${input.stage} mix=${input.mix} ` +
      `seconds=${engine.time.toFixed(2)} victory=${engine.result?.victory} reason=${engine.result?.reason} ` +
      `stalls=${stallWindows} realSeconds=${output.realSeconds.toFixed(2)}`,
  );
  if (probe) {
    for (const team of [0, 1] as const) {
      const units = engine.store.units.filter(
        (u) => u.hp > 0 && u.team === team && !u.hero,
      );
      const intents: Record<string, number> = {};
      const distances: number[] = [];
      for (const unit of units) {
        intents[unit.movementIntent] = (intents[unit.movementIntent] ?? 0) + 1;
        const enemy = engine.index.nearest(unit, 2000);
        if (enemy)
          distances.push(Math.hypot(unit.x - enemy.x, unit.y - enemy.y));
      }
      distances.sort((a, b) => a - b);
      console.log(
        JSON.stringify({
          team,
          living: units.length,
          intents,
          targets: units.filter((u) => u.target >= 0).length,
          stuck: units.filter((u) => (u.stuck?.attempts ?? 0) > 0).length,
          distanceQuartiles: [0, 0.25, 0.5, 0.75].map(
            (q) => distances[Math.floor(distances.length * q)] ?? null,
          ),
          bounds: units.length
            ? {
                left: Math.min(...units.map((u) => u.x)),
                right: Math.max(...units.map((u) => u.x)),
                top: Math.min(...units.map((u) => u.y)),
                bottom: Math.max(...units.map((u) => u.y)),
              }
            : null,
        }),
      );
      console.log(
        JSON.stringify(
          units
            .filter((u) => u.kind === "spearman")
            .slice(0, 8)
            .map((u) => {
              const enemy = engine.index.nearest(u, 2000);
              const squad = engine.squads[u.squad];
              return {
                id: u.id,
                x: u.x,
                y: u.y,
                target: u.target,
                intent: u.movementIntent,
                slot: { x: squad.x + u.slotX, y: squad.y + u.slotY },
                closest: enemy
                  ? {
                      id: enemy.id,
                      x: enemy.x,
                      y: enemy.y,
                      distance: Math.hypot(enemy.x - u.x, enemy.y - u.y),
                    }
                  : null,
              };
            }),
        ),
      );
    }
  }
  return output;
}

const all = process.argv.includes("--all");
const runs = (
  all
    ? flowCases
    : [
        {
          id: 0,
          n: Number(arg("n", "100")),
          stage: Number(arg("stage", "4")),
          mix: mixes,
        },
      ]
).map(diagnose);
const checks = flowChecks(runs, arg("checks", "full") === "full");
const output = {
  format: 1,
  method:
    "Actual rbush; fixed 20Hz; no skill actions or run effects; sample every 5s; hero excluded from soldier damage and contact; --n adds to 40 starters; idle means holding without contact",
  runs,
  checks,
};
const json = arg("json", "");
if (json) {
  mkdirSync(dirname(json), { recursive: true });
  writeFileSync(json, JSON.stringify(output, null, 2) + "\n");
}
if (process.argv.includes("--check")) {
  for (const check of checks)
    console.log(
      `${check.pass ? "PASS" : "FAIL"} ${check.name}: ${check.actual.toFixed(4)} / ${check.limit}`,
    );
  if (checks.some((check) => !check.pass)) process.exitCode = 1;
}
