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
import { defaultBattleConfiguration } from "../src/idlearmy/battle/runtime";
import type { Rect } from "../src/battle-core/domain";

const totals = [500, 1000, 2000] as const;
const ranks = ["infantry", "infantry", "spearman", "archer", "infantry", "cavalry", "spearman", "archer"] as const;
const seconds = 12;
const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    trace: { type: "boolean", default: false }, repeats: { type: "string", default: "3" },
    "behavior-only": { type: "boolean", default: false }, profile: { type: "boolean", default: false },
    "movement-v3": { type: "boolean", default: false }, scene: { type: "string" },
  },
});
const repeats = Number(values.repeats);
if (!Number.isInteger(repeats) || repeats < 1 || repeats > 5) throw new Error("Choose 1 to 5 repeats");

type Scene = "plains" | "congested";
const scenes = (values.scene ? [values.scene] : values["movement-v3"] ? ["plains", "congested"] : ["plains"]) as Scene[];
if (scenes.some(scene => scene !== "plains" && (scene !== "congested" || !values["movement-v3"])))
  throw new Error("Choose plains, or congested with --movement-v3");

function setupBattle(total: number, scene: Scene = "plains") {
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
  let configuration = values["movement-v3"] ? defaultBattleConfiguration : setup.configuration;
  if (scene === "congested" && configuration) {
    const obstacles: Rect[] = [];
    let edge = 0;
    const widths = [54, 110, 22, 100, 54];
    for (const [i, w] of widths.entries()) {
      const left = width * (i + 1) / 6 - w / 2;
      obstacles.push({ x: edge, y: 535, width: left - edge, height: 40 });
      edge = left + w;
    }
    obstacles.push({ x: edge, y: 535, width: width - edge, height: 40 });
    configuration = {
      ...configuration, version: "prototype-v41-v3-r006-congested",
      rules: {
        ...configuration.rules, balance: { ...configuration.rules.balance, width },
        terrains: { ...configuration.rules.terrains,
          plains: { ...configuration.rules.terrains.plains, obstacles },
        },
      },
    };
  }
  return new ArmyBattle({
    ...setup,
    configuration,
    scene: { terrain: "plains", world: { ...prototypeWorld, width } },
    armies: [army(0), army(1)],
  });
}

function observeContact(battle: ArmyBattle) {
  const hits = [0, 0], damage = [0, 0], meleeHits = [0, 0];
  let firstHitTick: number | null = null;
  battle.events.subscribe((event) => {
    if (event.type !== "damage" || !event.observation) return;
    const team = event.observation.source.team;
    firstHitTick ??= event.tick;
    hits[team]++;
    if (event.observation.source.kind !== "archer") meleeHits[team]++;
    damage[team] += event.amount;
  });
  return { hits, damage, meleeHits, get firstHitTick() { return firstHitTick; } };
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

function runMeasured(total: number, scene: Scene) {
  (globalThis as typeof globalThis & { gc?: () => void }).gc?.();
  const beforeDeployment = memorySample();
  const battle = setupBattle(total, scene);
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
  let formationAI = 0, logicEvents = 0, presentationEvents = 0, visualDepth = 0, pathPlanning = 0, pathCalls = 0;
  let passagePlanning = 0;
  const entered = new Set<number>(), crossed = new Set<number>();
  let stoppedUnitTicks = 0, approachingUnitTicks = 0;
  const doors = battle.terrain.definition.obstacles.slice(1).map((next, i) => {
    const prev = battle.terrain.definition.obstacles[i];
    return [prev.x + prev.width, next.x] as const;
  });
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
    const route = battle.terrain.navigation.route.bind(battle.terrain.navigation);
    battle.terrain.navigation.route = (...args) => {
      const start = performance.now();
      const result = route(...args);
      pathPlanning += performance.now() - start;
      pathCalls++;
      return result;
    };
    const passages = battle.terrain.passages;
    if (passages) {
      const decide = passages.update.bind(passages);
      passages.update = (...args) => {
        const start = performance.now();
        decide(...args);
        passagePlanning += performance.now() - start;
      };
    }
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
    formationAI = logicEvents = presentationEvents = pathPlanning = passagePlanning = 0;
    const begin = performance.now();
    battle.step(false, observer);
    const totalMs = performance.now() - begin;
    timings.push({
      tick: battle.tick, total: totalMs, movement: phases.movement, spatialRebuild: indexRebuild,
      // Collision can rebuild its broadphase internally. Allocate that time only to the index.
      collision: Math.max(0, phases.collision - inCollision), combat: phases.combat,
      motion: phases.motion, result: phases.result,
      formationAI, movementExcludingFormationAI: Math.max(0, phases.movement - formationAI),
      logicEvents, presentationEvents, pathPlanning, passagePlanning,
    });
    // Throughput observation is outside the measured fixed step.
    if (scene === "congested") for (const u of battle.store.units) {
      if (u.hp <= 0) continue;
      if (u.y >= 535 && u.y <= 575) entered.add(u.id);
      if (entered.has(u.id) && (u.team === 0 ? u.y < 535 - u.stats.radius : u.y > 575 + u.stats.radius)) crossed.add(u.id);
      if (u.y > 515 && u.y < 595 && !crossed.has(u.id) && doors.some(([left, right]) => u.x >= left && u.x <= right)) {
        approachingUnitTicks++;
        if (!u.moving) stoppedUnitTicks++;
      }
    }
    if (battle.tick % battle.hz === 0) {
      const sample = memorySample();
      peakHeapUsed = Math.max(peakHeapUsed, sample.heapUsed);
      peakRss = Math.max(peakRss, sample.rss);
    }
  }
  const fromContact = timings.filter((row) => contact.firstHitTick !== null && row.tick >= contact.firstHitTick);
  if (contact.hits.some((hits) => hits === 0) || fromContact.length < battle.hz * 3)
    throw new Error("Fixture did not measure sustained real contact: " + total);
  if (scene === "congested" && (!crossed.size || contact.meleeHits.some(hits => hits === 0)))
    throw new Error(`Congested fixture did not cross and fight in melee: ${total} (crossed: ${crossed.size}, melee: ${contact.meleeHits})`);
  const afterBattle = memorySample();
  return {
    timings, fromContact,
    evidence: {
      actual: total, hz: battle.hz, formations: battle.armies.map((army) => army.formations.length),
      scene, seed: battle.seed, rulesVersion: battle.configuration.rulesVersion,
      officers: battle.armies.map((army) => army.formations.length),
      ordinary: battle.armies.map((army) => army.formations.reduce((n, f) => n + f.soldiers.length, 0)),
      world: battle.terrain.world, ticks: battle.tick, firstHitTick: contact.firstHitTick,
      hits: contact.hits, meleeHits: contact.meleeHits, damage: contact.damage, alive: battle.store.alive, dead: battle.store.dead,
      navigation: { searches: battle.terrain.navigation.searches, profiledCalls: values.profile ? pathCalls : null },
      ...(scene === "congested" ? {
        obstacles: battle.terrain.definition.obstacles,
        passage: { entered: entered.size, crossed: crossed.size, stoppedUnitTicks, approachingUnitTicks },
      } : {}),
      outcome: battle.result, rebuildCalls, contactTicks: fromContact.length,
      memoryBytes: { beforeDeployment, afterDeployment, afterBattle, peakHeapUsed, peakRss },
    },
  };
}

function timingSummary(rows: ReturnType<typeof runMeasured>["timings"]) {
  const phases = ["total", "movement", "spatialRebuild", "collision", "combat", "motion", "result"] as const;
  const profile = ["formationAI", "movementExcludingFormationAI", "pathPlanning", "passagePlanning", "logicEvents", "presentationEvents"] as const;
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
  const warmups: { scene: Scene; ticks: number }[] = [];
  const scenarios = scenes.flatMap(scene => {
    const warmup = setupBattle(totals[0], scene);
    for (let i = 0; i < 140 && !warmup.result; i++) warmup.step();
    warmups.push({ scene, ticks: warmup.tick });
    return totals.map(total => {
      const runs = Array.from({ length: repeats }, () => runMeasured(total, scene));
      return {
        scene, total, allTicks: timingSummary(runs.flatMap((run) => run.timings)),
        afterFirstDamage: timingSummary(runs.flatMap((run) => run.fromContact)),
        runs: runs.map(({ timings, fromContact, evidence }) => ({
          ...evidence, totalTick: summarize(timings.map((row) => row.total)),
          contactTick: summarize(fromContact.map((row) => row.total)),
        })),
      };
    });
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
    repeats, simulatedSecondsPerRun: seconds, warmupTicks: warmups[0].ticks, warmups,
    ...(values.profile ? {
      profile: "Inclusive combat/movement subphases; GC process-wide including warmup and explicit collection",
      gc: { count: gc.length, totalMs: gc.reduce((sum, n) => sum + n, 0), maxMs: Math.max(0, ...gc) },
    } : {}),
    scenarios,
  }, null, 2));
}
