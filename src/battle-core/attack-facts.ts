import type { Point, Soldier } from "./domain";
import type { BattleEvents } from "./events";

/** Optional V4 attack telemetry. Never retains or mutates a target entity. */
export class AttackFacts {
  private nextId = 0;
  private readonly windingUp = new Map<number, { id: number; targetId: number }>();

  constructor(private readonly events: BattleEvents) {}

  start(source: Soldier, target: Soldier, time: number): void {
    const id = ++this.nextId;
    this.windingUp.set(source.id, { id, targetId: target.id });
    this.events.publish({ type: "attackStarted", attackId: id, amount: 0 }, time, source.id, target.id, source);
  }

  take(sourceId: number): number | undefined {
    const attack = this.windingUp.get(sourceId);
    this.windingUp.delete(sourceId);
    return attack?.id;
  }

  interrupt(source: Soldier, time: number): void {
    const attack = this.windingUp.get(source.id);
    if (attack) {
      this.windingUp.delete(source.id);
      this.cancel(source.id, attack.targetId, source, time, attack.id);
    }
  }

  cancel(sourceId: number, targetId: number, position: Point, time: number, attackId?: number, impactId?: number): void {
    this.events.publish({
      type: "attackCancelled", attackId: attackId ?? null, impactId: impactId ?? null, amount: 0,
    }, time, sourceId, targetId, position);
  }

  hit(source: Soldier, target: Soldier, time: number, amount: number, attackId?: number, impactId?: number): void {
    this.events.publish({
      type: "attackHit", attackId: attackId ?? null, impactId: impactId ?? null, amount,
    }, time, source.id, target.id, target);
  }
}
