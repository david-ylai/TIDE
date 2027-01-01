import type { Point, Soldier } from "./domain";
import type { DynamicFrontageRules } from "./front-bearing";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import { pressureLegClear } from "./frontage-pressure";
import { canSkipRearPoint, mountedCourse, continueApproach, type MountedCourse } from "./soldier-ai/mounted-reentry";
import { rejoinRoute, type RejoinRules } from "./front-rejoin";

type Claim = { point: Point; radius: number; owner?: number };
type Approach = { advance: Point; space: Point; foe: Soldier; following?: Point[] };
type Idle = { since: number; next: number; released: boolean; leg?: Approach; bestGap?: number;
  legProgress?: { point: Point; remaining: number; time: number };
  course?: MountedCourse;
  failed?: { point: Point; until: number } };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angles = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map(a => a * Math.PI / 6);

/** Bounded repair of a local order; never changes a soldier or chooses an army route. */
export class FrontRecovery {
  private readonly waiting = new Map<number, Idle>();
  constructor(private readonly timing: NonNullable<DynamicFrontageRules["recovery"]>, private readonly soft: number,
    private readonly rejoin?: RejoinRules, private readonly stableApproach = false) {}

  reset(id: number) { this.waiting.delete(id); }

  order(unit: Soldier, origin: Point, index: SpatialIndex, terrain: BattleTerrain, claims: readonly Claim[],
    time: number, ready: boolean, lost: boolean, cohesionRadii = 23, trackProgress = false, stableLeg = false, reentryTarget?: number) {
    if (ready || unit.attackAt >= 0 || unit.garrison) {
      this.reset(unit.id);
      return { release: false };
    }
    let state = this.waiting.get(unit.id);
    if (!state) {
      state = { since: time, next: time, released: false };
      this.waiting.set(unit.id, state);
    }
    const advanced = unit.moving && Math.hypot(unit.x - unit.prevX, unit.y - unit.prevY) > .12;
    if (reentryTarget !== undefined || state.course)
      state.course = mountedCourse(unit, reentryTarget, state.course, time, this.timing.rescan);
    if (trackProgress) {
      const enemy = index.nearest(unit, unit.stats.radius * 20);
      const gap = enemy ? distance(unit, enemy) : Infinity;
      if (state.bestGap === undefined || gap < state.bestGap - unit.stats.radius * .5) {
        state.bestGap = gap;
        state.since = time;
        state.released = false;
      }
    }
    if (advanced && !trackProgress || !this.rejoin && time < unit.cooldown) {
      state.since = time;
      state.released = false;
    }
    const leash = Math.max(unit.stats.radius * cohesionRadii, distance(unit, origin));
    const accepts = (point: Point) => distance(point, origin) <= leash;
    const friendly = terrain.friendlyRadius(unit);
    const available = (p: Point) => !claims.some(c => {
      const limit = (c.radius + friendly) * this.soft;
      return c.owner !== unit.id && Math.abs(c.point.x-p.x) < limit && Math.abs(c.point.y-p.y) < limit &&
        distance(c.point, p) < limit;
    }) &&
      !(state.failed && state.failed.until > time && distance(state.failed.point, p) < unit.stats.radius);
    const clear = (from: Point, to: Point) => accepts(to) &&
      pressureLegClear(unit, from, to, terrain, index, this.soft);
    const inReach = (p: Point, e: Soldier) => e.hp > 0 &&
      distance(p, e) <= terrain.attackRange(unit) + e.stats.radius && terrain.canAttack(p, e, false);
    const course = state.course?.direction;
    let invalid = lost;
    if (state.leg) {
      const leg = state.leg;
      const arrived = distance(leg.advance, unit) < unit.stats.radius * .34;
      // Keep the entry into a long detour intact. Near the exit, consume
      // at most one rear point and only with a clear, unclaimed next leg.
      const next = leg.following && leg.following.length <= 2 ? leg.following[0] : undefined;
      const skip = this.stableApproach && !arrived && next &&
        canSkipRearPoint(unit, reentryTarget, leg.foe, leg.advance, next) &&
        available(next) && clear(unit, next);
      if (arrived || skip) leg.advance = leg.following?.shift() ?? leg.space;
      const useful = leg.following ? leg.foe.hp > 0 && distance(unit, leg.space) > unit.stats.radius * .34 : inReach(leg.space, leg.foe);
      if (stableLeg) {
        const remaining = distance(unit, leg.advance);
        if (state.legProgress?.point !== leg.advance || remaining < state.legProgress.remaining - unit.stats.radius * .35)
          state.legProgress = { point: leg.advance, remaining, time };
      }
      const stuck = stableLeg && state.legProgress && time - state.legProgress.time >= this.timing.release;
      const slotFree = useful && !stuck && available(leg.space);
      if (slotFree && clear(unit, leg.advance)) {
        return { leg, release: false, idleSeconds: time - state.since };
      }
      // Repair a blocked leg at a waypoint. If only the final slot was lost,
      // prefer a full replan when due. Otherwise bridge the rescan interval.
      if (course && arrived && useful && leg.following && !stuck &&
          (slotFree || time < state.next || !clear(unit, leg.advance))) {
        const step = continueApproach(unit, leg.foe, course, angles, p => available(p) && clear(unit, p));
        if (step) {
          state.leg = { advance: step, space: step, foe: leg.foe, following: [] };
          state.legProgress = undefined;
          return { leg: state.leg, release: true, idleSeconds: time - state.since };
        }
      }
      if (stuck) state.failed = { point: leg.space, until: time + this.timing.release };
      state.leg = undefined;
      state.legProgress = undefined;
      invalid = true;
    }
    const elapsed = time - state.since;
    if (trackProgress && elapsed >= this.timing.release && !state.released) invalid = true;
    const release = invalid || (elapsed >= this.timing.rescan && !!unit.movementWait && !state.released);
    if (release) state.released = true;
    if (!(invalid && (!this.rejoin || time >= state.next) || elapsed >= this.timing.reposition && time >= state.next))
      return { release, idleSeconds: elapsed };
    state.next = time + this.timing.rescan;
    const reach = terrain.attackRange(unit);
    const local = index.nearby(unit.x, unit.y, unit.stats.radius * 14, unit.team === 0 ? 1 : 0)
      .filter(e => e.hp > 0 && distance(unit, e) <= unit.stats.radius * 14)
      .sort((a, b) => distance(a, unit) - distance(b, unit) || a.id - b.id).slice(0, 5);
    const options: Array<{ point: Point; foe: Soldier; gap: number }> = [];
    for (const foe of local) {
      const facing = Math.atan2(unit.y - foe.y, unit.x - foe.x);
      const radius = reach + foe.stats.radius - Math.min(reach * .2, unit.stats.radius * .45);
      for (const a of angles) {
        const point = { x: foe.x + Math.cos(facing + a) * radius, y: foe.y + Math.sin(facing + a) * radius };
        if (accepts(point) && available(point) && terrain.isFree(point, unit.stats.radius) && inReach(point, foe))
          options.push({ point, foe, gap: distance(unit, point) });
      }
    }
    options.sort((a, b) => a.gap - b.gap || a.foe.id - b.foe.id);
    const straight = options.find(o => clear(unit, o.point));
    if (straight) state.leg = { advance: straight.point, space: straight.point, foe: straight.foe };
    if (!state.leg && elapsed >= this.timing.release && options.length) {
      let best = Infinity;
      const facing = Math.atan2(options[0].point.y - unit.y, options[0].point.x - unit.x);
      for (const a of angles) {
        const stride = unit.stats.radius * 2.4;
        const bend = { x: unit.x + Math.cos(facing + a) * stride, y: unit.y + Math.sin(facing + a) * stride };
        if (!available(bend) || !clear(unit, bend)) continue;
        for (const { point, foe } of options.slice(0, 8)) {
          const detour = distance(point, bend);
          if (detour >= best || !clear(bend, point)) continue;
          state.leg = { advance: bend, space: point, foe };
          best = detour;
        }
      }
    }
    if (!state.leg && this.rejoin && elapsed >= this.rejoin.detourSeconds) {
      const route = rejoinRoute(unit, index, terrain, this.rejoin, accepts, available, this.soft);
      if (route) state.leg = { advance: route.path[0], space: route.path.at(-1)!,
        foe: route.foe, following: route.path.slice(1) };
    }
    return { leg: state.leg, release, idleSeconds: elapsed };
  }
}
