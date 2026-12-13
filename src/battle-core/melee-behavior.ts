import type { BattleRules } from "./rules";
import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import { segmentDistance } from "./contact-space";

export const meleeStyleIds = ["sword", "shield", "pike"] as const;
export type MeleeStyleId = (typeof meleeStyleIds)[number];

/** Optional doctrine for the shared melee planner. Not a second attack system. */
export interface MeleeBehavior {
  readonly weapon: "short" | "reach";
  readonly attackDot?: number;
  readonly range?: number;
  readonly preferredGap: number;
  readonly ranks: 1 | 2 | 3;
  readonly cohesionRadii: number;
  readonly wingRadii: number;
  readonly flankFormation: boolean;
  readonly supportFromRear: boolean;
  readonly rearProbeSeconds?: number;
  readonly frontDefense?: { readonly dot: number; readonly damageFactor: number };
}

export function behaviorOf(rules: Pick<BattleRules, "meleeBehaviors">, unit: { readonly meleeStyle?: MeleeStyleId }) {
  return unit.meleeStyle === undefined ? undefined : rules.meleeBehaviors?.[unit.meleeStyle];
}

/** A reach weapon can extend past a friendly screen, but not through a nearer opponent. */
export function legalThrust(style: MeleeBehavior | undefined, source: Soldier, target: Soldier,
  index: SpatialIndex, from: Point = source): boolean {
  if (style?.attackDot !== undefined) {
    const x=target.x-from.x,y=target.y-from.y,length=Math.hypot(x,y);
    if(length>0 && (x*Math.sin(source.heading)-y*Math.cos(source.heading))/length<style.attackDot) return false;
  }
  if (style?.weapon !== "reach") return true;
  const dx = target.x - from.x, dy = target.y - from.y, length = Math.hypot(dx, dy);
  return !index.nearby(from.x, from.y, length, target.team).some(blocker => {
    if (blocker.id === target.id || blocker.hp <= 0) return false;
    const along = (blocker.x - from.x) * dx + (blocker.y - from.y) * dy;
    return along > 0 && along < length * (length - Math.min(2, target.stats.radius * .5))
      && segmentDistance(from, target, blocker) < blocker.stats.radius * .8;
  });
}

export function directionalDefense(style: MeleeBehavior | undefined, target: Soldier, origin: Point): number {
  const guard = style?.frontDefense;
  if (!guard) return 1;
  const dx = origin.x - target.x, dy = origin.y - target.y, length = Math.hypot(dx, dy);
  return length > 0 && (dx * Math.sin(target.heading) - dy * Math.cos(target.heading)) / length >= guard.dot
    ? guard.damageFactor : 1;
}

export function classifyHitDirection(target: Point & {readonly heading: number}, origin: Point,
  frontDot: number, backDot = -frontDot) {
  if (!Number.isFinite(frontDot) || !Number.isFinite(backDot) || frontDot > 1 || backDot < -1 || frontDot < backDot)
    throw new Error("Invalid directional sectors");
  const dx=origin.x-target.x,dy=origin.y-target.y,length=Math.hypot(dx,dy);
  const dot=length ? (dx*Math.sin(target.heading)-dy*Math.cos(target.heading))/length : 0;
  return Object.freeze({dot,sector:dot>=frontDot ? "front" as const : dot<=backDot ? "back" as const : "side" as const});
}
