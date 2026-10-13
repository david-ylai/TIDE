import type { BattleEngine } from "../src/expedition/battle/engine";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import type { Team, UnitKind } from "../src/expedition/model";

export const flowCases = [
  { id: 1, n: 120, stage: 4, mix: "std" },
  { id: 2, n: 100, stage: 3, mix: "std" },
  { id: 3, n: 400, stage: 10, mix: "std" },
  { id: 4, n: 1000, stage: 15, mix: "std" },
  { id: 5, n: 1000, stage: 15, mix: "inf" },
] as const;

export const flowMixes: Record<string, Partial<Record<UnitKind, number>>> = {
  std: { infantry: 0.3, spearman: 0.2, archer: 0.4, cavalry: 0.1 },
  inf: { infantry: 1 },
  spear: { infantry: 0.5, spearman: 0.5 },
  melee: { infantry: 0.5, spearman: 0.3, cavalry: 0.2 },
};

export function formationGeometry(engine: BattleEngine, team: Team) {
  const groups = engine.squads.filter(
    (s) =>
      s.team === team &&
      s.members.some((id) => engine.store.require(id).hp > 0),
  );
  const bounds = groups.map((s) => {
    const units = s.members
      .map((id) => engine.store.require(id))
      .filter((u) => u.hp > 0);
    const halfWidth = Math.max(
      ...units.map((u) => Math.abs(u.slotX) + u.stats.radius),
    );
    return { squadId: s.id, x: s.x, y: s.y, halfWidth };
  });
  let squadOverlaps = 0;
  for (let i = 0; i < bounds.length; i++)
    for (let j = i + 1; j < bounds.length; j++)
      if (
        Math.hypot(bounds[i].x - bounds[j].x, bounds[i].y - bounds[j].y) <
        bounds[i].halfWidth + bounds[j].halfWidth - 1e-6
      )
        squadOverlaps++;
  const main = groups.filter((s) => s.kind !== "cavalry");
  const units = main
    .flatMap((s) => s.members.map((id) => engine.store.require(id)))
    .filter((u) => u.hp > 0);
  const width = units.length
    ? Math.max(...units.map((u) => u.x + u.stats.radius)) -
      Math.min(...units.map((u) => u.x - u.stats.radius))
    : 0;
  const direction = team === 0 ? 1 : -1;
  const firstY = Math.min(...main.map((s) => s.y * direction));
  const first = main.filter((s) => s.y * direction <= firstY + B.slotSpacing);
  const front = first
    .flatMap((s) => s.members.map((id) => engine.store.require(id)))
    .filter((u) => u.hp > 0);
  const frontWidth = front.length
    ? Math.max(...front.map((u) => u.x + u.stats.radius)) -
      Math.min(...front.map((u) => u.x - u.stats.radius))
    : 0;
  return { squadOverlaps, width, frontWidth, squads: bounds };
}

export function flowSample(engine: BattleEngine, team: Team) {
  let total = 0,
    contact = 0,
    idle = 0,
    unsettled = 0,
    inFormation = 0;
  const byKind: Partial<Record<UnitKind, { total: number; contact: number }>> =
    {};
  for (const unit of engine.store.units) {
    if (unit.hp <= 0 || unit.team !== team || unit.hero) continue;
    total++;
    // Preserve the attachment's contact definition, rather than redefining participation to pass.
    const engaged = !!engine.index.nearest(
      unit,
      unit.stats.range + unit.stats.radius + 6,
    );
    const entry = (byKind[unit.kind] ??= { total: 0, contact: 0 });
    entry.total++;
    if (engaged) {
      contact++;
      entry.contact++;
    } else {
      if (unit.movementIntent === "holding") idle++;
      unsettled++;
      const squad = engine.squads[unit.squad];
      if (
        Math.hypot(
          unit.x - squad.x - unit.slotX,
          unit.y - squad.y - unit.slotY,
        ) <=
        2.5 * B.slotSpacing
      )
        inFormation++;
    }
  }
  return {
    total,
    contact,
    idle,
    byKind,
    contactRatio: contact / Math.max(1, total),
    idleRatio: idle / Math.max(1, total),
    formationIntegrity: unsettled ? inFormation / unsettled : 1,
    squadOverlaps: formationGeometry(engine, team).squadOverlaps,
  };
}

export type FlowSample = ReturnType<typeof flowSample>;
export interface FlowRun {
  id: number;
  input: { n: number; stage: number; mix: string; formation: string };
  opening: { soldiers: number; geometry: ReturnType<typeof formationGeometry> };
  result: {
    seconds: number;
    victory?: boolean;
    reason?: string;
    alive: readonly number[];
    stallWindows: number;
  };
  samples: { time: number; sides: [FlowSample, FlowSample]; deaths: number }[];
  damage: Partial<Record<string, number>>;
  perSoldierDamage: Partial<Record<UnitKind, number>>;
  realSeconds: number;
}

export function flowChecks(runs: readonly FlowRun[], full = false) {
  const checks: {
    name: string;
    actual: number;
    limit: number;
    pass: boolean;
    round: number;
  }[] = [];
  const upper = (name: string, actual: number, limit: number, round = 6) =>
    checks.push({ name, actual, limit, pass: actual <= limit, round });
  const lower = (name: string, actual: number, limit: number, round = 6) =>
    checks.push({ name, actual, limit, pass: actual >= limit, round });
  const mean = (values: number[]) =>
    values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  for (const run of runs) {
    upper(
      `scenario-${run.id}: opening squad overlaps`,
      run.opening.geometry.squadOverlaps,
      0,
    );
    if (run.opening.soldiers >= 600)
      lower(
        `scenario-${run.id}: front width`,
        run.opening.geometry.frontWidth,
        B.width * 0.8,
      );
    if (run.id === 2) {
      const pike = run.samples.find((s) => Math.abs(s.time - 15) < 0.01)
        ?.sides[0].byKind.spearman;
      lower(
        "scenario-2: pike contact at 15s",
        pike ? pike.contact / Math.max(1, pike.total) : 0,
        0.35,
      );
    }
    if (run.id === 3)
      upper(
        "scenario-3: mean idle through 20s",
        mean(
          run.samples
            .filter((s) => s.time <= 20.01)
            .map((s) => s.sides[0].idleRatio),
        ),
        0.12,
      );
    if (run.id === 4) {
      const pike = run.samples.find((s) => Math.abs(s.time - 15) < 0.01)
        ?.sides[0].byKind.spearman;
      lower(
        "scenario-4: pike contact at 15s",
        pike ? pike.contact / Math.max(1, pike.total) : 0,
        0.35,
      );
      const early = run.samples.filter((s) => s.time <= 30.01);
      lower(
        "scenario-4: mean contact through 30s",
        mean(early.map((s) => s.sides[0].contactRatio)),
        0.45,
      );
      upper(
        "scenario-4: mean idle through 30s",
        mean(early.map((s) => s.sides[0].idleRatio)),
        0.12,
      );
      lower(
        "scenario-4: pike/infantry per-soldier damage",
        (run.perSoldierDamage.spearman ?? 0) /
          Math.max(1, run.perSoldierDamage.infantry ?? 0),
        0.5,
      );
    }
    if (full && run.id === 5) {
      upper("scenario-5: duration", run.result.seconds, 150, 7);
      upper("scenario-5: stalls", run.result.stallWindows, 2, 7);
      upper(
        "scenario-5: timeout",
        Number(run.result.reason === "timeout"),
        0,
        7,
      );
    }
    if (full && run.id === 1) {
      let longest = 0,
        current = 0;
      for (const sample of run.samples) {
        current =
          sample.sides[0].contact === 0 && sample.sides[0].idleRatio > 0.3
            ? current + 5
            : 0;
        longest = Math.max(longest, current);
      }
      upper("scenario-1: idle zero-contact sequence", longest, 5, 7);
    }
  }
  return checks;
}
