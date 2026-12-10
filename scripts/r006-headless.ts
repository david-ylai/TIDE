import { createHash } from "node:crypto";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { parseArgs } from "node:util";
import { PerformanceObserver } from "node:perf_hooks";
import { setImmediate } from "node:timers/promises";
import type { BattlePhase, BattleStepObserver } from "../src/battle-core/observation";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import type { ArmyDeployment } from "../src/idlearmy/battle/contracts";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";
import { prototypeWorld } from "../src/idlearmy/data/prototype-terrain";
import { initialFormation } from "../src/idlearmy/progression";

const totals = [500, 1000, 2000] as const;
const ranks = ["infantry", "infantry", "spearman", "archer", "infantry", "cavalry", "spearman", "archer"] as const;
const seconds = 12;
const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    trace: { type: "boolean", default: false }, repeats: { type: "string", default: "3" },
    "behavior-only": { type: "boolean", default: false }, profile: { type: "boolean", default: false },
  },
});
const repeats = Number(values.repeats);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 5) throw new Error("Choose 1 to 5 repeats");

function setupBattle(total: number) {
  // Maximum 26 roles per formation; count the officer once in each fixed grid slot.
  const perSide = total / 2;
  const groups = Math.ceil(perSide / 26), columns = Math.ceil(groups / 3);
  const width = Math.max(prototypeWorld.width, columns * 88 + 144);
  const army = (side: 0 | 1): ArmyDeployment => {
    const formations = Array.from({ length: groups }, (_, i) => {
      const count = Math.floor(perSide / groups) + Number(i < perSide % groups);
      return {
        ...initialFormation("group-" + i, ranks[i % ranks.length]),
        tier: count > 21 ? "advanced" as const : "normal" as const,
        soldierCount: count - 1,
      };
    });
    return {
      progress: { id: side === 0 ? "blue" : "red", formations },
      positions: Object.fromEntries(formations.map((f, i) => [f.id, {
        x: width / 2 + (i % columns - (columns - 1) / 2) * 88,
        y: side === 0 ? 650 + Math.floor(i / columns) * 78 : 470 - Math.floor(i / columns) * 78,
      }])),
    };
  };
  const setup = sandboxSetup("contact");
  return new ArmyBattle({
    ...setup,
    scene: { terrain: "plains", world: { ...prototypeWorld, width } },
    armies: [army(0), army(1)],
  });
}

function observeContact(battle: ArmyBattle) {
  const hits = [0, 0], damage = [0, 0];
  let firstHitTick: number | null = null;
  battle.events.subscribe((event) => {
    if (event.type !== "damage" || !event.observation) return;
    const team = event.observation.source.team;
    firstHitTick ??= event.tick;
    hits[team]++;
    damage[team] += event.amount;
  });
  return { hits, damage, get firstHitTick() { return firstHitTick; } };
}

function memorySample() {
  const { heapUsed, heapTotal, rss, arrayBuffers } = process.memoryUsage();
  return { heapUsed, heapTotal, rss, arrayBuffers };
}

function summarize(values: number[]) {
  if (!values.length) throw new Error("No timing samples");
  const sorted = [...values].sort((a, b) => a - b);
  return {
    meanMs: values.reduce((sum, n) => sum + n, 0) / values.length,
    p95Ms: sorted[Math.ceil(values.length * 0.95) - 1],
    maxMs: sorted.at(-1),
  };
}

function runMeasured(total: number) {
  (globalThis as typeof globalThis & { gc?: () => void }).gc?.();
  const beforeDeployment = memorySample();
  const battle = setupBattle(total);
  const afterDeployment = memorySample();
  if (battle.store.units.length !== total || battle.store.alive.some((size) => size !== total / 2))
    throw new Error("Incorrect deployed role count");
  const contact = observeContact(battle);
  const phases = { movement: 0, spatial: 0, collision: 0, motion: 0, combat: 0, result: 0 };
  let phase: BattlePhase | undefined, started = 0;
  let indexRebuild = 0, inCollision = 0, rebuildCalls = 0;
  const observer: BattleStepObserver = {
    begin(next) {
      const now = performance.now();
      if (phase) phases[phase] += now - started;
      phase = next;
      started = now;
    },
    end() {
      if (phase) phases[phase] += performance.now() - started;
      phase = undefined;
    },
  };
  const original = battle.index.rebuild.bind(battle.index);
  battle.index.rebuild = (units) => {
    const begin = performance.now();
    original(units);
    const used = performance.now() - begin;
    indexRebuild += used;
    if (phase === "collision") inCollision += used;
    rebuildCalls++;
  };
  let formationAI = 0, logicEvents = 0, presentationEvents = 0, visualDepth = 0;
  if (values.profile) {
    const update = battle.regimentalFormation.update.bind(battle.regimentalFormation);
    battle.regimentalFormation.update = (...args) => {
      const start = performance.now();
      update(...args);
      formationAI += performance.now() - start;
    };
    const publish = battle.events.publish.bind(battle.events);
    battle.events.publish = (...args) => {
      const start = performance.now();
      publish(...args);
      logicEvents += performance.now() - start;
    };
    const present = battle.events.present.bind(battle.events), expire = battle.events.expire.bind(battle.events);
    battle.events.present = (...args) => {
      const start = performance.now();
      visualDepth++;
      present(...args);
      visualDepth--;
      presentationEvents += performance.now() - start;
    };
    battle.events.expire = (...args) => {
      if (visualDepth) return expire(...args);
      const start = performance.now();
      expire(...args);
      presentationEvents += performance.now() - start;
    };
  }
  const timings = [];
  let peakHeapUsed = afterDeployment.heapUsed, peakRss = afterDeployment.rss;
  for (let i = 0; i < battle.hz * seconds && !battle.result; i++) {
    for (const key of Object.keys(phases) as BattlePhase[]) phases[key] = 0;
    indexRebuild = inCollision = 0;
    formationAI = logicEvents = presentationEvents = 0;
    const begin = performance.now();
    battle.step(false, observer);
    const totalMs = performance.now() - begin;
    timings.push({
      tick: battle.tick, total: totalMs, movement: phases.movement, spatialRebuild: indexRebuild,
      // Collision can rebuild its broadphase internally. Allocate that time only to the index.
      collision: Math.max(0, phases.collision - inCollision), combat: phases.combat,
      motion: phases.motion, result: phases.result,
      formationAI, movementExcludingFormationAI: Math.max(0, phases.movement - formationAI),
      logicEvents, presentationEvents,
    });
    if (battle.tick % battle.hz === 0) {
      const sample = memorySample();
      peakHeapUsed = Math.max(peakHeapUsed, sample.heapUsed);
      peakRss = Math.max(peakRss, sample.rss);
    }
  }
  const fromContact = timings.filter((row) => contact.firstHitTick !== null && row.tick >= contact.firstHitTick);
  if (contact.hits.some((hits) => hits === 0) || fromContact.length < battle.hz * 3)
    throw new Error("Fixture did not measure sustained real contact: " + total);
  const afterBattle = memorySample();
  return {
    timings, fromContact,
    evidence: {
      actual: total, hz: battle.hz, formations: battle.armies.map((army) => army.formations.length),
      officers: battle.armies.map((army) => army.formations.length),
      ordinary: battle.armies.map((army) => army.formations.reduce((n, f) => n + f.soldiers.length, 0)),
      world: battle.terrain.world, ticks: battle.tick, firstHitTick: contact.firstHitTick,
      hits: contact.hits, damage: contact.damage, alive: battle.store.alive, dead: battle.store.dead,
      outcome: battle.result, rebuildCalls, contactTicks: fromContact.length,
      memoryBytes: { beforeDeployment, afterDeployment, afterBattle, peakHeapUsed, peakRss },
    },
  };
}

function timingSummary(rows: ReturnType<typeof runMeasured>["timings"]) {
  const phases = ["total", "movement", "spatialRebuild", "collision", "combat", "motion", "result"] as const;
  const profile = ["formationAI", "movementExcludingFormationAI", "logicEvents", "presentationEvents"] as const;
  return Object.fromEntries(
    [...phases, ...(values.profile ? profile : [])]
      .map((key) => [key, summarize(rows.map((row) => row[key]))]),
  );
}

function trace(battle: ArmyBattle, maxTicks: number) {
  const contact = observeContact(battle);
  const hash = createHash("sha256");
  const digestEvent = (value: unknown) => hash.update(JSON.stringify(value, (key, item: unknown) =>
    key === "sessionId" || key === "eventId" ? undefined : item instanceof Map || item instanceof Set
      ? [...item] : item,
  ) + "\n");
  battle.events.subscribe(event => {
    if (!values["behavior-only"]) return digestEvent(event);
    // Compare every original combat fact and physical field; ignore only the
    // changed event namespace, correlation fields and newly emitted terminal notices.
    if ("reason" in event && event.reason === "battleSettled") return;
    const fact = Object.fromEntries(Object.entries(event).filter(([key]) =>
      key !== "sequence" && !(key === "attackId" && "dueTick" in event)));
    digestEvent(fact);
  });
  battle.combat.observeAttackStart = (source, target, distance, reach) =>
    digestEvent([battle.tick, source.id, target.id, distance, reach]);
  const actual = battle.store.units.length;
  for (let i = 0; i < maxTicks && !battle.result; i++) {
    battle.step();
    digestEvent({
      tick: battle.tick, units: battle.store.units, squads: battle.squads,
      commands: battle.regimentalFormation.commands, impacts: battle.combat.impacts, result: battle.result,
    });
  }
  if (contact.hits.some((hits) => hits === 0)) throw new Error("Trace did not reach combat");
  return {
    actual, ticks: battle.tick, damage: contact.damage, hits: contact.hits, firstHitTick: contact.firstHitTick,
    alive: battle.store.alive, dead: battle.store.dead, power: battle.powers,
    outcome: battle.result, sha256: hash.digest("hex"),
  };
}

if (values.trace) {
  const contact = totals.map((total) => {
    const battle = setupBattle(total);
    return trace(battle, battle.hz * seconds);
  });
  const settlementControl = trace(new ArmyBattle(sandboxSetup("contact")), 800);
  if (!settlementControl.outcome) throw new Error("Settlement control did not finish");
  console.log(JSON.stringify({ contact, settlementControl }, null, 2));
} else {
  const gc: number[] = [];
  const observer = values.profile ? new PerformanceObserver(list => {
    for (const entry of list.getEntries()) gc.push(entry.duration);
  }) : undefined;
  observer?.observe({ entryTypes: ["gc"] });
  const warmup = setupBattle(totals[0]);
  for (let i = 0; i < 140 && !warmup.result; i++) warmup.step();
  const scenarios = totals.map((total) => {
    const runs = Array.from({ length: repeats }, () => runMeasured(total));
    return {
      total, allTicks: timingSummary(runs.flatMap((run) => run.timings)),
      afterFirstDamage: timingSummary(runs.flatMap((run) => run.fromContact)),
      runs: runs.map(({ timings, fromContact, evidence }) => ({
        ...evidence, totalTick: summarize(timings.map((row) => row.total)),
        contactTick: summarize(fromContact.map((row) => row.total)),
      })),
    };
  });
  if (observer) {
    await setImmediate();
    await setImmediate();
    observer.disconnect();
  }
  console.log(JSON.stringify({
    environment: { node: process.version, platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model, logicalCpus: cpus().length, totalMemoryBytes: totalmem(),
      gcExposed: "gc" in globalThis },
    repeats, simulatedSecondsPerRun: seconds, warmupTicks: warmup.tick,
    ...(values.profile ? {
      profile: "Inclusive combat/movement subphases; GC process-wide including warmup and explicit collection",
      gc: { count: gc.length, totalMs: gc.reduce((sum, n) => sum + n, 0), maxMs: Math.max(0, ...gc) },
    } : {}),
    scenarios,
  }, null, 2));
}
