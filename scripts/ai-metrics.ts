import type { BattleEngine } from "../src/expedition/battle/engine";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { rangedRanges } from "../src/expedition/battle/ranged-distance";
import { isEngaged } from "../src/expedition/battle/formation-slots";
import { unitKinds } from "../src/expedition/model";

const summary = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: values.length,
    mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0,
    p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
    max: sorted.at(-1) ?? 0,
  };
};
/** Read-only observer. Timed simulation excludes this diagnostic's spatial queries. */
export class AIMetrics {
  private touched = new Set<number>();
  private retargets = new Map<number, number>();
  private contactRetargets = new Map<number, number>();
  private contactDelays: number[] = [];
  private stateChanges = new Map<number, { mode: string; at: number }>();
  private rapidStateChanges = 0;
  private endStuck = 0;
  private assignments: {
    squad: number;
    slot: number;
    since: number;
    eligible: number;
  }[] = [];
  private eligibleAssignmentDelays: number[] = [];
  private dangerStreak = new Map<number, number>();
  private maxDangerSeconds = 0;
  private assignmentDelays: number[] = [];
  private targetDelays: number[] = [];
  private vacancies: { squad: number; slot: number; since: number }[] = [];
  private fillDelays: number[] = [];
  private recent = new Map<
    number,
    { x: number; y: number; since: number; actionAt: number }
  >();
  private archerDirections = new Map<number, { sign: number; time: number }>();
  private reversals = new Map<number, number>();
  private riders = new Set<number>();
  private riderPlans = new Map<
    number,
    { target: number; side: number; at: number }
  >();
  private escapes = new Set<number>();
  private resumed = new Set<number>();
  private pikeDistances: number[] = [];
  private invalidStarts = 0;
  private archerDangerMoves = 0;
  private routeReplans = 0;
  private maxSevereOverlap = 0;
  private maxStuck = 0;
  private maxInaction = 0;
  private starts = 0;
  private sampleCount = 0;
  private timing: number[] = [];
  private aiTime: number[] = [];
  private routeFailures = new Set<number>();
  private previousTargets = new Map<number, number>();
  private observedDeadTargets = new Map<number, number>();
  private censoredContactRetargets = 0;
  private lastDamageAt = 0;
  constructor(private readonly engine: BattleEngine) {
    engine.combat.observeAttackStart = (source, _target, distance, reach) => {
      if (source.hero) return;
      this.starts++;
      this.touched.add(source.id);
      if (source.kind !== "archer" && distance > reach + B.arrivalEpsilon)
        this.invalidStarts++;
      if (source.kind === "spearman") this.pikeDistances.push(distance);
      if (source.kind === "archer" && this.escapes.has(source.id))
        this.resumed.add(source.id);
    };
    engine.events.subscribe((e) => {
      if (e.type === "damage" && e.sourceId !== null && e.observation) {
        this.lastDamageAt = engine.time;
        const source = engine.store.require(e.sourceId);
        if (!source.hero) this.touched.add(source.id);
        if (
          !source.hero &&
          source.kind === "cavalry" &&
          e.observation.target.kind === "archer"
        )
          this.riders.add(source.id);
      }
      if (e.type === "death" && e.targetId !== null) {
        const dead = engine.store.require(e.targetId),
          squad = engine.squads[dead.squad];
        if (
          dead.hero ||
          dead.kind === "archer" ||
          dead.kind === "cavalry" ||
          dead.slotIndex === undefined
        )
          return;
        if (
          squad.members.some((id) => {
            const u = engine.store.require(id);
            return (
              u.hp > 0 &&
              u.slotY * (u.team === 0 ? 1 : -1) >
                dead.slotY * (u.team === 0 ? 1 : -1)
            );
          })
        ) {
          const watch = {
            eligible: 0,
            squad: dead.squad,
            slot: dead.slotIndex,
            since: engine.time,
          };
          this.vacancies.push(watch);
          this.assignments.push(watch);
        }
      }
    });
  }
  tick(elapsed: number): void {
    const b = this.engine;
    this.timing.push(elapsed);
    this.aiTime.push(b.lastAIMilliseconds);
    for (const u of b.store.units) {
      let danger = false;
      if (u.hp <= 0 || u.hero) {
        this.retargets.delete(u.id);
        this.contactRetargets.delete(u.id);
        continue;
      }
      const old = this.previousTargets.get(u.id);
      if (
        old !== undefined &&
        old >= 0 &&
        (b.store.get(old)?.hp ?? 0) <= 0 &&
        this.observedDeadTargets.get(u.id) !== old
      ) {
        this.observedDeadTargets.set(u.id, old);
        const nearby = b.index.nearest(
          u,
          u.kind === "archer"
            ? u.stats.range * b.terrain.sample(u.x, u.y).range
            : B.localEngage,
        );
        if (nearby) this.retargets.set(u.id, b.time);
        const contact = b.index.nearest(u, u.stats.range);
        if (contact && !u.raid && u.ranged?.mode !== "retreating")
          this.contactRetargets.set(u.id, b.time);
      }
      const target = b.store.get(u.target);
      if (target && target.hp > 0 && this.retargets.has(u.id)) {
        this.targetDelays.push(b.time - this.retargets.get(u.id)!);
        this.retargets.delete(u.id);
      }
      if (target && target.hp > 0 && this.contactRetargets.has(u.id)) {
        this.contactDelays.push(b.time - this.contactRetargets.get(u.id)!);
        this.contactRetargets.delete(u.id);
      } else if (
        this.contactRetargets.has(u.id) &&
        (u.ranged?.mode === "retreating" || !b.index.nearest(u, u.stats.range))
      ) {
        this.contactRetargets.delete(u.id);
        this.censoredContactRetargets++;
      }
      this.previousTargets.set(u.id, u.target);
      if (u.kind === "archer" && u.ranged) {
        const previous = this.stateChanges.get(u.id);
        if (previous?.mode !== u.ranged.mode) {
          if (previous && b.time - previous.at < 0.6 - 1e-8)
            this.rapidStateChanges++;
          this.stateChanges.set(u.id, {
            mode: u.ranged.mode,
            at: previous ? b.time : -Infinity,
          });
        }
      }
      if (u.kind === "archer" && u.moving) {
        const dy = (u.y - u.prevY) * (u.team === 0 ? 1 : -1),
          sign = Math.sign(dy);
        if (Math.abs(dy) > 0.35) {
          const oldDirection = this.archerDirections.get(u.id);
          if (
            oldDirection &&
            oldDirection.sign !== sign &&
            b.time - oldDirection.time < 0.8
          )
            this.reversals.set(u.id, (this.reversals.get(u.id) ?? 0) + 1);
          if (!oldDirection || oldDirection.sign !== sign)
            this.archerDirections.set(u.id, { sign, time: b.time });
        }
        if (
          u.ranged?.mode === "retreating" &&
          Math.hypot(u.x - u.prevX, u.y - u.prevY) > 0.35
        )
          this.escapes.add(u.id);
        const safe = rangedRanges(
          u,
          b.terrain.sample(u.x, u.y).range,
        ).minimumSafeRange;
        let threat;
        let nearest = safe;
        for (const v of b.index.nearby(
          u.prevX,
          u.prevY,
          safe,
          u.team === 0 ? 1 : 0,
        )) {
          const d = Math.hypot(v.x - u.prevX, v.y - u.prevY);
          if (v.hp > 0 && v.kind !== "archer" && d < nearest) {
            threat = v;
            nearest = d;
          }
        }
        if (
          threat &&
          u.intendedTravel &&
          Math.hypot(u.intendedTravel.x, u.intendedTravel.y) > 0.35 &&
          u.intendedTravel.x * (threat.x - u.prevX) +
            u.intendedTravel.y * (threat.y - u.prevY) >
            0.35 * safe
        ) {
          this.archerDangerMoves++;
          danger = true;
        }
      }
      const streak = danger ? (this.dangerStreak.get(u.id) ?? 0) + 1 / B.hz : 0;
      this.dangerStreak.set(u.id, streak);
      this.maxDangerSeconds = Math.max(this.maxDangerSeconds, streak);
    }
    for (let i = this.assignments.length - 1; i >= 0; i--) {
      const v = this.assignments[i],
        squad = b.squads[v.squad];
      const living = squad.members
        .map((id) => b.store.require(id))
        .filter((u) => u.hp > 0);
      const row = squad.slots?.[v.slot]?.y;
      const rear = (u: (typeof living)[number]) =>
        row !== undefined && (u.slotY - row) * (u.team === 0 ? 1 : -1) > 0;
      if (living.some((u) => u.slotIndex === v.slot)) {
        this.assignmentDelays.push(b.time - v.since);
        this.eligibleAssignmentDelays.push(v.eligible);
        this.assignments.splice(i, 1);
      } else if (!living.some(rear)) this.assignments.splice(i, 1);
      else if (living.some((u) => rear(u) && !isEngaged(u, b.store)))
        v.eligible += 1 / B.hz;
      else v.eligible = 0;
    }
    if (b.tick % B.hz !== 0) return;
    this.sampleCount++;
    let overlaps = 0,
      stuck = 0,
      inaction = 0;
    for (const u of b.store.units) {
      if (u.hp <= 0 || u.hero) continue;
      const nearby = [
        ...b.index.nearby(u.x, u.y, 16, 0),
        ...b.index.nearby(u.x, u.y, 16, 1),
      ];
      for (const v of nearby)
        if (
          v.id > u.id &&
          v.hp > 0 &&
          Math.hypot(u.x - v.x, u.y - v.y) <
            (u.stats.radius + v.stats.radius) *
              (u.team === v.team ? B.softCollision : 1) *
              0.5
        )
          overlaps++;
      const progress = this.recent.get(u.id);
      if (
        !progress ||
        Math.hypot(u.x - progress.x, u.y - progress.y) >= B.stuckProgress ||
        u.attackAt >= 0
      ) {
        this.recent.set(u.id, {
          x: u.x,
          y: u.y,
          since: b.time,
          actionAt: u.attackStarted,
        });
      } else if (b.time - progress.since >= 8) {
        const queued = nearby.some(
          (v) =>
            v.id !== u.id &&
            v.hp > 0 &&
            v.team === u.team &&
            (u.y - v.y) * (u.team === 0 ? 1 : -1) > 0,
        );
        const legal =
          u.attackAt >= 0 ||
          b.time < u.cooldown ||
          u.ranged?.mode === "retreating" ||
          (u.raid?.phase === "reform" && b.time < (u.raid.reformUntil ?? 0)) ||
          queued;
        if (!legal && u.movementIntent !== "holding") stuck++;
        if (!legal && b.index.nearest(u, u.stats.range + 16)) inaction++;
      }
    }
    this.maxSevereOverlap = Math.max(this.maxSevereOverlap, overlaps);
    this.maxStuck = Math.max(this.maxStuck, stuck);
    this.maxInaction = Math.max(this.maxInaction, inaction);
    this.endStuck = stuck;
    for (let i = this.vacancies.length - 1; i >= 0; i--) {
      const v = this.vacancies[i],
        squad = b.squads[v.squad],
        slot = squad.slots?.[v.slot];
      const alive = squad.members
        .map((id) => b.store.require(id))
        .filter((u) => u.hp > 0);
      if (!slot || !alive.length) {
        this.vacancies.splice(i, 1);
        continue;
      }
      if (
        alive.some(
          (u) =>
            Math.hypot(u.x - squad.x - slot.x, u.y - squad.y - slot.y) <=
            B.slotSpacing,
        )
      ) {
        this.fillDelays.push(b.time - v.since);
        this.vacancies.splice(i, 1);
      }
    }
    for (const squad of b.squads) {
      if (squad.kind !== "cavalry" || !squad.order) continue;
      const o = squad.order,
        old = this.riderPlans.get(squad.id);
      if (old && old.side !== o.side) this.routeReplans++;
      if (!old || old.side !== o.side || old.target !== o.targetSquad)
        this.riderPlans.set(squad.id, {
          target: o.targetSquad,
          side: o.side,
          at: b.time,
        });
      if (
        o.routeProgress &&
        b.time - o.routeProgress.since > 18 &&
        squad.members.some((id) => {
          const u = b.store.require(id);
          return (
            u.hp > 0 &&
            (u.raid?.phase === "bypass" || u.raid?.phase === "outward")
          );
        })
      )
        this.routeFailures.add(squad.id);
    }
  }
  report() {
    const all = this.engine.store.units.filter((u) => !u.hero);
    const riders = all.filter((u) => u.kind === "cavalry").length;
    return {
      contactRatio: this.touched.size / all.length,
      participationByKind: [0, 1].flatMap((team) =>
        unitKinds.map((kind) => {
          const units = all.filter((u) => u.team === team && u.kind === kind);
          return {
            team,
            kind,
            total: units.length,
            acted: units.filter((u) => this.touched.has(u.id)).length,
            deadWithoutActing: units.filter(
              (u) => u.hp <= 0 && !this.touched.has(u.id),
            ).length,
            survivingWithoutActing: units.filter(
              (u) => u.hp > 0 && !this.touched.has(u.id),
            ).length,
          };
        }),
      ),
      secondsSinceDamage: this.engine.time - this.lastDamageAt,
      contacted: this.touched.size,
      soldiers: all.length,
      invalidMeleeStarts: this.invalidStarts,
      attackStarts: this.starts,
      maxStuck: this.maxStuck,
      maxInaction: this.maxInaction,
      stuckAtLastSample: this.endStuck,
      contactRetargetDelay: summary(this.contactDelays),
      censoredContactRetargets: this.censoredContactRetargets,
      assignmentDelay: summary(this.assignmentDelays),
      eligibleAssignmentDelay: summary(this.eligibleAssignmentDelays),
      maxArcherDangerApproachSeconds: this.maxDangerSeconds,
      archerRapidStateChanges: this.rapidStateChanges,
      retargetDelay: summary(this.targetDelays),
      unresolvedRetargets: this.retargets.size,
      fillDelay: summary(this.fillDelays),
      pendingVacancies: this.vacancies.length,
      pikeStrikeDistance: summary(this.pikeDistances),
      archerDangerMoves: this.archerDangerMoves,
      archerRapidReversals: [...this.reversals.values()].reduce(
        (a, b) => a + b,
        0,
      ),
      maxArcherRapidReversals: Math.max(0, ...this.reversals.values()),
      archersRetreated: this.escapes.size,
      archersResumed: this.resumed.size,
      cavalryBacklineRate: riders ? this.riders.size / riders : null,
      cavalryBacklineHits: this.riders.size,
      routeReplans: this.routeReplans,
      failedRoutes: this.routeFailures.size,
      maxSevereOverlapPairs: this.maxSevereOverlap,
      samples: this.sampleCount,
      simulationMs: summary(this.timing),
      aiMs: summary(this.aiTime),
      finite: all.every((u) => Number.isFinite(u.x + u.y + u.hp)),
      populationRetained:
        all.length ===
        this.engine.store.alive[0] +
          this.engine.store.alive[1] +
          this.engine.store.dead[0] +
          this.engine.store.dead[1],
    };
  }
}
