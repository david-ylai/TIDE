import type { BattleEngine } from "../battle/engine";
import type { DamageObservation } from "../battle/observation";
import { expeditionBalance as B } from "../data/balance";
import { trialMeasurement as M } from "../data/battle-trials";
import { unitKinds, type Point, type Soldier, type Team } from "../model";

interface KindMetrics {
  team: Team;
  kind: string;
  hero: boolean;
  kills: number;
  damage: number;
  taken: number;
}
interface Gap extends Point {
  deathAt: number;
  openedAt: number | null;
  filledAt: number | null;
  status: "watching" | "filled" | "censored" | "unavailable";
  sourceId: number;
}
interface Travel extends Point {
  dx: number;
  dy: number;
  active: boolean;
}
const melee = (u: Soldier) =>
  !u.hero && (u.kind === "infantry" || u.kind === "spearman");

export class TrialTelemetry {
  private battle!: BattleEngine;
  private readonly rows = new Map<string, KindMetrics>();
  private readonly riderHits = new Set<number>();
  private readonly earlyRiderHits = new Set<number>();
  private readonly reversingUnits = new Set<number>();
  private readonly movedArchers = new Set<number>();
  private readonly attackingArchers = new Set<number>();
  private readonly retreatingArchers = new Set<number>();
  private readonly turnedPikes = new Set<number>();
  private readonly travel = new Map<number, Travel>();
  private readonly pikeHeadings = new Map<number, number>();
  private readonly pendingDeaths: DamageObservation[] = [];
  private readonly gaps: Gap[] = [];
  private firstHit: number | null = null;
  private hitCount = 0;
  private peak = 0;
  private reversals = 0;
  private movingSamples = 0;
  private frontalPikeContacts = 0;
  private flankPikeContacts = 0;
  private hash = 2166136261;

  attach(battle: BattleEngine): void {
    this.battle = battle;
    this.peak = battle.store.alive[0] + battle.store.alive[1];
    for (const team of [0, 1] as const)
      for (const kind of unitKinds) this.row(team, kind, false);
    this.row(0, battle.setup.hero, true);
    for (const u of battle.store.units) {
      this.travel.set(u.id, { x: u.x, y: u.y, dx: 0, dy: 0, active: false });
      if (u.kind === "spearman") this.pikeHeadings.set(u.id, u.heading);
    }
  }
  private row(team: Team, kind: string, hero: boolean): KindMetrics {
    const key = `${team}:${kind}:${hero}`;
    let row = this.rows.get(key);
    if (!row) {
      row = { team, kind, hero, kills: 0, damage: 0, taken: 0 };
      this.rows.set(key, row);
    }
    return row;
  }
  readonly observeDamage = (event: DamageObservation): void => {
    this.firstHit ??= event.at;
    this.hitCount++;
    const source = this.row(
      event.source.team,
      event.source.kind,
      event.source.hero,
    );
    source.damage += event.damage;
    source.kills += Number(event.killed);
    this.row(event.target.team, event.target.kind, event.target.hero).taken +=
      event.damage;
    if (
      event.source.team === 0 &&
      !event.source.hero &&
      event.source.kind === "cavalry" &&
      event.target.team === 1 &&
      event.target.kind === "archer"
    ) {
      this.riderHits.add(event.source.id);
      if (event.at <= 20) this.earlyRiderHits.add(event.source.id);
    }
    const pike =
      event.source.kind === "spearman"
        ? event.source
        : event.target.kind === "spearman"
          ? event.target
          : null;
    const rider =
      event.source.kind === "cavalry"
        ? event.source
        : event.target.kind === "cavalry"
          ? event.target
          : null;
    if (pike && rider) {
      const dx = rider.x - pike.x,
        dy = rider.y - pike.y;
      const dot =
        (Math.sin(pike.heading) * dx - Math.cos(pike.heading) * dy) /
        (Math.hypot(dx, dy) || 1);
      if (dot > B.pikeFrontalDot) this.frontalPikeContacts++;
      else this.flankPikeContacts++;
    }
    if (
      event.killed &&
      event.target.team === 0 &&
      !event.target.hero &&
      (event.target.kind === "infantry" || event.target.kind === "spearman")
    )
      this.pendingDeaths.push(event);
    const text = `${event.at}:${event.source.id}:${event.target.id}:${event.damage}:${event.killed};`;
    for (let i = 0; i < text.length; i++)
      this.hash = Math.imul(this.hash ^ text.charCodeAt(i), 16777619) >>> 0;
  };
  sample(): void {
    const battle = this.battle;
    this.peak = Math.max(
      this.peak,
      battle.store.alive[0] + battle.store.alive[1],
    );
    const live = battle.store.units.filter((u) => u.hp > 0);
    for (const death of this.pendingDeaths.splice(0)) {
      if (
        live.some(
          (u) =>
            u.team === 1 &&
            Math.hypot(u.x - death.target.x, u.y - death.target.y) <=
              M.frontContactRadius,
        )
      )
        this.gaps.push({
          x: death.target.x,
          y: death.target.y,
          deathAt: death.at,
          openedAt: null,
          filledAt: null,
          status: "watching",
          sourceId: death.target.id,
        });
    }
    for (const gap of this.gaps) {
      if (gap.status !== "watching") continue;
      const occupying = live.some(
        (u) =>
          u.team === 0 &&
          melee(u) &&
          Math.hypot(u.x - gap.x, u.y - gap.y) <= M.gapFillRadius,
      );
      if (occupying && gap.openedAt !== null) {
        gap.filledAt = battle.time;
        gap.status = "filled";
        continue;
      }
      if (occupying && gap.openedAt === null) {
        gap.status = "unavailable";
        continue;
      }
      if (gap.openedAt === null) {
        const candidate = live.find(
          (u) =>
            u.team === 0 &&
            melee(u) &&
            u.y >= gap.y &&
            Math.hypot(u.x - gap.x, u.y - gap.y) <= M.gapCandidateRadius &&
            this.clearPath(u, gap, live),
        );
        if (candidate) gap.openedAt = battle.time;
      }
      if (battle.result || battle.time - gap.deathAt >= M.gapWatchSeconds)
        gap.status = gap.openedAt === null ? "unavailable" : "censored";
    }
    for (const u of live) {
      if (u.kind === "archer" && u.team === 1 && !u.hero) {
        const dx = u.x - u.prevX,
          dy = u.y - u.prevY;
        if (u.moving && Math.hypot(dx, dy) >= B.motionThreshold)
          this.movedArchers.add(u.id);
        if (u.attackAt >= 0) this.attackingArchers.add(u.id);
        const target = battle.store.get(u.target);
        if (
          u.moving &&
          target &&
          target.hp > 0 &&
          Math.hypot(target.x - u.x, target.y - u.y) <
            B.archerRetreatDistance &&
          dx * (u.x - target.x) + dy * (u.y - target.y) > 0
        )
          this.retreatingArchers.add(u.id);
      }
      if (u.kind === "spearman") {
        const initial = this.pikeHeadings.get(u.id)!;
        if (
          Math.abs(
            Math.atan2(
              Math.sin(u.heading - initial),
              Math.cos(u.heading - initial),
            ),
          ) >
          Math.PI / 6
        )
          this.turnedPikes.add(u.id);
      }
    }
    if (
      Math.round(battle.time * B.hz) %
        Math.round(M.movementSampleSeconds * B.hz) !==
      0
    )
      return;
    for (const u of live) {
      const before = this.travel.get(u.id)!;
      const dx = u.x - before.x,
        dy = u.y - before.y,
        distance = Math.hypot(dx, dy);
      const moving = distance >= M.movementMinimum && u.moving;
      if (this.firstHit !== null && moving) {
        this.movingSamples++;
        if (
          before.active &&
          (dx * before.dx + dy * before.dy) /
            (distance * (Math.hypot(before.dx, before.dy) || 1)) <
            M.reversalDot
        ) {
          this.reversals++;
          this.reversingUnits.add(u.id);
        }
      }
      this.travel.set(u.id, { x: u.x, y: u.y, dx, dy, active: moving });
    }
  }
  private clearPath(
    unit: Soldier,
    gap: Point,
    live: readonly Soldier[],
  ): boolean {
    const distance = Math.hypot(gap.x - unit.x, gap.y - unit.y);
    const steps = Math.ceil(distance / M.pathSampleSpacing);
    for (let i = 1; i <= steps; i++) {
      const x = unit.x + ((gap.x - unit.x) * i) / steps,
        y = unit.y + ((gap.y - unit.y) * i) / steps;
      if (
        this.battle.terrain.definition.obstacles.some(
          (o) =>
            x > o.x - unit.stats.radius &&
            x < o.x + o.width + unit.stats.radius &&
            y > o.y - unit.stats.radius &&
            y < o.y + o.height + unit.stats.radius,
        )
      )
        return false;
      if (
        live.some(
          (other) =>
            other.id !== unit.id &&
            Math.hypot(other.x - x, other.y - y) <
              (unit.stats.radius + other.stats.radius) *
                (other.team === unit.team ? B.softCollision : 1),
        )
      )
        return false;
    }
    return true;
  }
  snapshot() {
    const filled = this.gaps
      .filter((g) => g.status === "filled")
      .map((g) => g.filledAt! - g.openedAt!);
    const sorted = [...filled].sort((a, b) => a - b);
    return {
      firstHitSeconds: this.firstHit,
      durationSeconds: this.battle.time,
      hitCount: this.hitCount,
      peakLiveSoldiers: this.peak,
      kinds: [...this.rows.values()].map((row) => ({ ...row })),
      cavalryHittingArchers: this.riderHits.size,
      cavalryHittingArchersBy20Seconds: this.earlyRiderHits.size,
      cavalry: this.battle.statistics.cavalry.map((report) => ({ ...report })),
      cavalryAttackerIds: [...this.riderHits].sort((a, b) => a - b),
      movementReversals: this.reversals,
      reversingUnits: this.reversingUnits.size,
      movingSamples: this.movingSamples,
      reversalRate: this.movingSamples
        ? this.reversals / this.movingSamples
        : null,
      enemyArchers: {
        moved: this.movedArchers.size,
        attackWindup: this.attackingArchers.size,
        retreated: this.retreatingArchers.size,
      },
      pikes: {
        turned: this.turnedPikes.size,
        frontalContacts: this.frontalPikeContacts,
        flankContacts: this.flankPikeContacts,
      },
      gaps: {
        frontDeaths: this.gaps.length,
        opened: this.gaps.filter((g) => g.openedAt !== null).length,
        filled: filled.length,
        censored: this.gaps.filter((g) => g.status === "censored").length,
        unavailable: this.gaps.filter((g) => g.status === "unavailable").length,
        watching: this.gaps.filter((g) => g.status === "watching").length,
        medianSeconds: sorted.length
          ? (sorted[Math.floor((sorted.length - 1) / 2)] +
              sorted[Math.floor(sorted.length / 2)]) /
            2
          : null,
        samples: this.gaps.map((g) => ({ ...g })),
      },
      damageTraceHash: this.hash.toString(16),
    };
  }
}
