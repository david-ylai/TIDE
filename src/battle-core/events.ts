import type {
  CavalryReport,
  HeroKind,
  Point,
  PresentationEvent,
  SkillReport,
} from "./domain";
import type { DamageObservation, DamageObserver } from "./observation";
import type { SoldierStore, HealthChange } from "./soldier-store";
import type { createTiming } from "./timing";
import type { BattleRules } from "./rules";

interface EventIdentity {
  readonly eventId: string;
  readonly sessionId: string;
  readonly sequence: number;
  readonly tick: number;
  readonly time: number;
  readonly sourceId: number | null;
  readonly targetId: number | null;
  readonly position: Readonly<Point>;
}
export type GameplayEvent = EventIdentity &
  (
    | {
        readonly type: "damage";
        readonly amount: number;
        readonly observation: DamageObservation | null;
      }
    | {
        readonly type: "death";
        readonly amount: 1;
        readonly team: 0 | 1;
        readonly hero: boolean;
        readonly rosterId: number;
      }
    | { readonly type: "knockback"; readonly amount: number }
    | { readonly type: "attackStarted"; readonly attackId: number; readonly amount: 0 }
    | {
        readonly type: "attackHit" | "attackCancelled";
        readonly attackId: number | null;
        readonly impactId: number | null;
        readonly amount: number;
      }
    | {
        readonly type: "armySkillCast" | "armySkillHit";
        readonly armyId: string;
        readonly skillId: string;
        readonly castId: number;
        readonly amount: 0;
      }
    | {
        readonly type: "battleSettled";
        readonly reason: "elimination" | "timeLimit";
        readonly resolution: "winner" | "draw" | "unresolved";
        readonly winnerArmyId: string | null;
        readonly remainingPower: readonly [number, number];
        readonly amount: 0;
      }
    | {
        readonly type: "skillCast" | "skillHit";
        readonly amount: number;
        readonly skill: HeroKind;
        readonly castId: number;
        readonly killed: boolean;
      }
    | {
        readonly type:
          "chargeReady" | "chargeImpact" | "chargeBlocked" | "controlApplied";
        readonly amount: number;
        readonly team: 0 | 1;
      }
    | {
        readonly type:
          | "impactScheduled"
          | "impactResolved"
          | "impactCancelled"
          | "projectileLaunched";
        readonly amount: 0;
        readonly impactId: number;
        readonly dueTick: number;
      }
  );
type Fact = GameplayEvent extends infer E
  ? E extends GameplayEvent
    ? Omit<E, keyof EventIdentity>
    : never
  : never;

export function createEvents(
  rules: BattleRules,
  timing: ReturnType<typeof createTiming>,
) {
  const { balance: B, presentation: P, effectPriority } = rules;
  const { tickAtTime } = timing;

  // Facts are delivered synchronously and never share the cosmetic budget.
  class BattleEvents {
    private sequence = 0;
    private readonly facts: GameplayEvent[] = [];
    private readonly visuals: PresentationEvent[] = [];
    private readonly listeners = new Set<(event: GameplayEvent) => void>();
    constructor(readonly sessionId: string) {}
    get gameplay(): readonly GameplayEvent[] {
      return this.facts;
    }
    get presentation(): readonly PresentationEvent[] {
      return this.visuals;
    }
    beginTick(): void {
      this.facts.length = 0;
    }
    subscribe(listener: (event: GameplayEvent) => void): () => void {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    private identity(
      time: number,
      sourceId: number | null,
      targetId: number | null,
      position: Point,
    ): EventIdentity {
      const sequence = ++this.sequence;
      return {
        eventId: `${this.sessionId}:${sequence}`,
        sessionId: this.sessionId,
        sequence,
        tick: tickAtTime(time),
        time,
        sourceId,
        targetId,
        position: Object.freeze({ x: position.x, y: position.y }),
      };
    }
    publish(
      fact: Fact,
      time: number,
      sourceId: number | null,
      targetId: number | null,
      position: Point,
    ): void {
      const event = Object.freeze({
        ...this.identity(time, sourceId, targetId, position),
        ...fact,
      }) as GameplayEvent;
      this.facts.push(event);
      for (const listener of this.listeners) listener(event);
    }
    present(
      kind: PresentationEvent["kind"],
      amount: number,
      time: number,
      sourceId: number | null,
      targetId: number | null,
      position: Point,
    ): void {
      const priority = effectPriority[kind];
      if (
        priority < 2 &&
        this.visuals.filter(
          (e) =>
            e.tick === tickAtTime(time) &&
            (kind === "death"
              ? e.kind === "death"
              : effectPriority[e.kind] === 0),
        ).length >= (kind === "death" ? P.maxDeathPerTick : P.maxNormalPerTick)
      )
        return;
      this.visuals.push(
        Object.freeze({
          ...this.identity(time, sourceId, targetId, position),
          x: position.x,
          y: position.y,
          type: kind,
          kind,
          amount,
          at: time,
        }),
      );
      this.expire(time);
    }
    expire(time: number): void {
      for (let i = this.visuals.length - 1; i >= 0; i--)
        if (
          time - this.visuals[i].at >
          (effectPriority[this.visuals[i].kind] >= 2
            ? P.importantSeconds
            : P.normalSeconds)
        )
          this.visuals.splice(i, 1);
      while (this.visuals.length > B.maxEffects) {
        let lowest = 0;
        for (let i = 1; i < this.visuals.length; i++)
          if (
            effectPriority[this.visuals[i].kind] <
            effectPriority[this.visuals[lowest].kind]
          )
            lowest = i;
        this.visuals.splice(lowest, 1);
      }
    }
    recordHealth(
      change: HealthChange,
      store: SoldierStore,
      hero: HeroKind | undefined,
    ): void {
      const { unit, sourceId, damage, killed, time, charge } = change;
      const source = sourceId === null ? undefined : store.get(sourceId);
      const snapshot = (u: typeof unit) =>
        Object.freeze({
          id: u.id,
          kind: (u.hero ? hero : undefined) ?? u.kind,
          hero: u.hero,
          team: u.team,
          x: u.x,
          y: u.y,
          heading: u.heading,
        });
      const observation = source
        ? Object.freeze({
            source: snapshot(source),
            target: snapshot(unit),
            at: time,
            damage,
            killed,
            charge,
          })
        : null;
      this.publish(
        { type: "damage", amount: damage, observation },
        time,
        sourceId,
        unit.id,
        unit,
      );
      if (killed) {
        this.publish(
          {
            type: "death",
            amount: 1,
            team: unit.team,
            hero: unit.hero,
            rosterId: unit.rosterId,
          },
          time,
          sourceId,
          unit.id,
          unit,
        );
        this.present("death", 1, time, sourceId, unit.id, unit);
      }
    }
  }

  const observeDamageFacts =
    (observer: DamageObserver) =>
    (event: GameplayEvent): void => {
      if (event.type === "damage" && event.observation)
        observer(event.observation);
    };

  return { BattleEvents, observeDamageFacts };
}

export type BattleEvents = InstanceType<ReturnType<typeof createEvents>["BattleEvents"]>;

export class BattleStatistics {
  readonly skills: SkillReport = {
    casts: 0,
    hits: 0,
    damage: 0,
    kills: 0,
    last: null,
  };
  damage = 0;
  kills = 0;
  casualties = 0;
  readonly cavalry: [CavalryReport, CavalryReport] = [0, 1].map(() => ({
    runupsCompleted: 0,
    effectiveImpacts: 0,
    bracedStops: 0,
    ridersHittingArchers: 0,
    backlineHits: 0,
  })) as [CavalryReport, CavalryReport];
  private readonly backlineRiders = [new Set<number>(), new Set<number>()];
  consume(event: GameplayEvent): void {
    if (event.type === "skillCast") {
      this.skills.casts++;
      this.skills.last = {
        skill: event.skill,
        castId: event.castId,
        hits: 0,
        damage: 0,
        kills: 0,
      };
    }
    if (event.type === "skillHit") {
      this.skills.hits++;
      this.skills.damage += event.amount;
      this.skills.kills += Number(event.killed);
      if (this.skills.last?.castId === event.castId) {
        this.skills.last.hits++;
        this.skills.last.damage += event.amount;
        this.skills.last.kills += Number(event.killed);
      }
    }
    if (event.type === "damage") this.damage += event.amount;
    if (event.type === "chargeReady")
      this.cavalry[event.team].runupsCompleted++;
    if (event.type === "chargeImpact")
      this.cavalry[event.team].effectiveImpacts++;
    if (event.type === "chargeBlocked") this.cavalry[event.team].bracedStops++;
    if (event.type === "damage" && event.amount > 0 && event.observation) {
      const { source, target } = event.observation;
      if (
        !source.hero &&
        source.kind === "cavalry" &&
        target.kind === "archer"
      ) {
        const report = this.cavalry[source.team];
        report.backlineHits++;
        this.backlineRiders[source.team].add(source.id);
        report.ridersHittingArchers = this.backlineRiders[source.team].size;
      }
    }
    if (event.type === "death" && !event.hero) {
      if (event.team === 1) this.kills++;
      else this.casualties++;
    }
  }
}
