import type { HeroKind, Soldier, Team, UnitKind, UnitStats } from "./domain";
import type { createUnitState } from "./unit-state";
import type { BattleRules } from "./rules";
import type { DamageObservation } from "./observation";

export interface HealthChange {
  readonly defense?: DamageObservation["defense"];
  readonly unit: Soldier;
  readonly sourceId: number | null;
  readonly damage: number;
  readonly killed: boolean;
  readonly time: number;
  readonly charge: boolean;
}

export function createSoldierStore(
  rules: BattleRules,
  unitState: ReturnType<typeof createUnitState>,
) {
  const { balance: B, unitProfiles: troops } = rules;
  const { soldierState } = unitState;

  class SoldierStore {
    private readonly soldiers: Soldier[] = [];
    private readonly byId = new Map<number, Soldier>();
    private readonly wounded = new Set<number>();
    private readonly rosterIds = new Set<number>();
    private time = 0;
    private readonly healthListeners = new Set<(change: HealthChange) => void>();
    constructor(private readonly assertWritable?: () => void) {}
    get units(): readonly Soldier[] {
      return this.soldiers;
    }
    sealDeployment(): void {
      Object.freeze(this.soldiers);
    }
    get(id: number): Soldier | undefined {
      return this.byId.get(id);
    }
    require(id: number): Soldier {
      const unit = this.get(id);
      if (!unit) throw new Error(`Unknown soldier ${id}`);
      return unit;
    }
    setTime(time: number): void {
      this.assertWritable?.();
      this.time = time;
    }
    deadRosterIds(): number[] {
      return this.soldiers
        .filter(
          (unit) =>
            unit.team === 0 &&
            !unit.hero &&
            !unit.leader &&
            this.wounded.has(unit.rosterId),
        )
        .map((unit) => unit.rosterId);
    }
    observeHealth(listener: (change: HealthChange) => void): () => void {
      this.healthListeners.add(listener);
      return () => this.healthListeners.delete(listener);
    }
    readonly alive = [0, 0];
    readonly dead = [0, 0];
    add(
      kind: UnitKind,
      team: Team,
      x: number,
      y: number,
      options: {
        rosterId?: number;
        healthRatio?: number;
        stats?: Partial<UnitStats>;
        hero?: boolean;
        heroKind?: HeroKind;
      } = {},
    ): Soldier {
      if (Object.isFrozen(this.soldiers)) throw new Error("Deployment is sealed");
      if (!Object.hasOwn(troops, kind) || (team !== 0 && team !== 1))
        throw new Error("Invalid soldier kind or team");
      const rosterId = options.rosterId ?? -1;
      if (
        !Number.isSafeInteger(rosterId) ||
        rosterId < -1 ||
        (team === 0 &&
          !options.hero &&
          rosterId >= 0 &&
          this.rosterIds.has(rosterId))
      )
        throw new Error("Duplicate or invalid roster ID");
      if (this.units.length >= B.capacity * 2 + 1)
        throw new Error("Soldier capacity exceeded");
      const stats = { ...troops[kind], ...options.stats };
      const ratio = options.healthRatio ?? 1;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(ratio) ||
        ratio <= 0 ||
        ratio > 1 ||
        (
          [
            "hp",
            "armor",
            "damage",
            "speed",
            "range",
            "radius",
            "interval",
            "windup",
          ] as const
        ).some((key) => !Number.isFinite(stats[key]) || stats[key] < 0) ||
        stats.hp <= 0 ||
        stats.radius <= 0 ||
        stats.interval <= 0 ||
        stats.armor > 1
      )
        throw new Error("Invalid individual soldier stats");
      const readTime = () => this.time;
      const soldier: Soldier = {
        id: this.units.length,
        rosterId: options.rosterId ?? -1,
        kind,
        team,
        hero: options.hero ?? false,
        ...(options.heroKind ? { heroKind: options.heroKind } : {}),
        hp: stats.hp * ratio,
        stats,
        x,
        y,
        prevX: x,
        prevY: y,
        heading: team === 0 ? 0 : Math.PI,
        squad: -1,
        slotX: 0,
        slotY: 0,
        target: -1,
        thinkAt: (this.units.length % 4) * 0.05,
        attackAt: -1,
        attackStarted: -1,
        attackTarget: -1,
        cooldown: (this.units.length % 5) * 0.07,
        hitUntil: 0,
        deathAt: -1,
        moving: false,
        movementIntent: "holding",
        get state() {
          return soldierState(this, readTime());
        },
        chargeDistance: 0,
        chargeReadyAt: 0,
      };
      this.soldiers.push(soldier);
      Object.defineProperty(soldier, "id", { writable: false });
      this.byId.set(soldier.id, soldier);
      if (team === 0 && !soldier.hero && rosterId >= 0)
        this.rosterIds.add(rosterId);
      if (!soldier.hero) this.alive[team]++;
      return soldier;
    }
    hurt(
      unit: Soldier,
      amount: number,
      time: number,
      context: { sourceId?: number; charge?: boolean; defense?: DamageObservation["defense"] } = {},
    ): boolean {
      this.assertWritable?.();
      if (this.get(unit.id) !== unit) throw new Error("Foreign soldier");
      if (
        !Number.isFinite(amount) ||
        amount < 0 ||
        !Number.isFinite(time) ||
        time < 0
      )
        throw new Error("Invalid damage");
      if (unit.hp <= 0 || amount <= 0) return false;
      this.time = time;
      const previous = unit.hp;
      unit.hp = Math.max(0, unit.hp - amount);
      unit.hitUntil = time + B.hitFlashSeconds;
      const killed = unit.hp <= 0;
      if (killed) {
        unit.deathAt = time;
        unit.attackAt = -1;
        unit.moving = false;
        if (!unit.hero) {
          this.alive[unit.team]--;
          this.dead[unit.team]++;
          if (unit.team === 0 && unit.rosterId >= 0)
            this.wounded.add(unit.rosterId);
        }
      }
      const change = {
        ...(context.defense ? {defense:context.defense} : {}),
        unit,
        sourceId: context.sourceId ?? null,
        damage: previous - unit.hp,
        killed,
        time,
        charge: context.charge ?? false,
      };
      for (const listener of this.healthListeners) listener(change);
      return killed;
    }
  }

  return { SoldierStore };
}

export type SoldierStore = InstanceType<ReturnType<typeof createSoldierStore>["SoldierStore"]>;
