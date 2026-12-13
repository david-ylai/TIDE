import type { Point, Rect, Soldier, TerrainKind } from "./domain";
import type { BattlefieldGeometry } from "./domain";
import type { BattleHighlandId } from "./domain";
import type { createTerrainNavigation } from "./terrain-navigation";
import type { createArrowTrajectory } from "./arrow-trajectory";
import type { BattleRules } from "./rules";
import type { BattleMovementPolicy } from "./movement-policy";
import { FormationPassages } from "./formation-passages";

export function createTerrain(
  rules: BattleRules,
  terrainNavigation: ReturnType<typeof createTerrainNavigation>,
  arrowTrajectory: ReturnType<typeof createArrowTrajectory>,
) {
  const { balance: B, terrains, maps: battlefields, highlands, highlandNav: H } = rules;
  const { TerrainNavigation, segmentInterval } = terrainNavigation;
  const { arrowArcHeight, arrowHeight } = arrowTrajectory;

  class BattleTerrain {
    private terrainDefinition;
    private readonly baseWalls: readonly Rect[];
    private readonly navigationRails: readonly Rect[];
    private obstacleBounds?: { left: number; right: number; top: number; bottom: number };
    get definition() { return this.terrainDefinition; }
    get localBodyClearance() {
      return rules.meleeContact ? { friendly: B.softCollision, enemy: rules.meleeContact.enemyScale } : undefined;
    }
    get opposingPathScale() { return rules.meleeContact?.enemyScale ?? 1; }
    // Spatial queries and hard terrain continue to use the physical radius.
    readonly friendlyRadius = (unit: Soldier) => rules.cavalryTrial?.infantryFriendlyFootprint &&
      unit.kind === "cavalry" && unit.chargeSpent
      ? Math.min(unit.stats.radius, rules.unitProfiles.infantry.radius)
      : unit.stats.radius;
    readonly highland;
    readonly navigation;
    readonly passages?: FormationPassages;
    constructor(
      readonly kind: TerrainKind,
      readonly world: BattlefieldGeometry = battlefields.legacy,
      highlandId?: BattleHighlandId,
      private readonly blockMeleeThroughObstacles = false,
      private readonly keepObstacleExitBounded = false,
      readonly traversal?: BattleMovementPolicy,
    ) {
      const original = terrains[kind],
        sx = world.width / B.width,
        sy = world.height / B.height;
      this.highland = highlandId ? highlands[highlandId] : undefined;
      this.terrainDefinition = this.highland
        ? {
            ...original,
            name: this.highland.name,
            effect: this.highland.hint,
            zones: [],
            obstacles: this.highland.walls,
          }
        : {
            ...original,
            zones: original.zones.map((r) => ({
              ...r,
              x: r.x * sx,
              y: r.y * sy,
              width: r.width * sx,
              height: r.height * sy,
            })),
            obstacles: original.obstacles.map((r) => ({
              ...r,
              x: r.x * sx,
              y: r.y * sy,
              width: r.width * sx,
              height: r.height * sy,
            })),
          };
      this.baseWalls = this.terrainDefinition.obstacles;
      this.measureObstacleBounds();
      // Ramp sides separate grades for walking, but do not block arrows.
      this.navigationRails = rules.rampAssault && this.highland ? this.highland.ramps.flatMap(r => {
        const top = r.entry.y < r.exit.y ? this.highland!.platform.y : this.highland!.platform.y + this.highland!.platform.height;
        const foot = r.entry.y < r.exit.y ? r.y : r.y + r.height;
        return [r.x - .1, r.x + r.width].map(x => ({ x, y: Math.min(foot, top), width: .1, height: Math.abs(top-foot) }));
      }) : [];
      this.navigation = new TerrainNavigation([...this.baseWalls, ...this.navigationRails], (p, r) =>
        this.isFree(p, r),
      );
      if (traversal?.passage && !this.highland)
        this.passages = new FormationPassages(this, rules.cavalryTrial?.approachPassageQueue);
    }
    setTestBlockers(input: readonly Rect[], units: readonly Soldier[]): boolean {
      if (!this.traversal?.passage || (this.highland && !rules.terrainMarch) || input.length > 8) return false;
      const changed = input.map(({ x, y, width, height }) => ({ x, y, width, height }));
      if (changed.some(o => ![o.x, o.y, o.width, o.height].every(Number.isFinite) ||
          o.x < 0 || o.y < 0 || o.width <= 0 || o.height <= 0 ||
          o.x + o.width > this.world.width || o.y + o.height > this.world.height ||
          units.some(u => u.hp > 0 && u.x > o.x - u.stats.radius && u.x < o.x + o.width + u.stats.radius &&
            u.y > o.y - u.stats.radius && u.y < o.y + o.height + u.stats.radius))) return false;
      const obstacles = [...this.baseWalls, ...changed];
      if (obstacles.length === this.definition.obstacles.length && obstacles.every((o, i) => {
        const previous = this.definition.obstacles[i];
        return o.x === previous.x && o.y === previous.y && o.width === previous.width && o.height === previous.height;
      })) return true;
      this.terrainDefinition = { ...this.terrainDefinition, obstacles };
      this.measureObstacleBounds();
      this.navigation.replaceWalls([...obstacles, ...this.navigationRails]);
      return true;
    }
    private measureObstacleBounds(): void {
      const walls = this.terrainDefinition.obstacles;
      this.obstacleBounds = walls.length ? {
        left: Math.min(...walls.map(o => o.x)), right: Math.max(...walls.map(o => o.x + o.width)),
        top: Math.min(...walls.map(o => o.y)), bottom: Math.max(...walls.map(o => o.y + o.height)),
      } : undefined;
    }
    sample(
      x: number,
      y: number,
    ): {
      speed: number;
      range: number;
      rangeBonus?: number;
      charge: boolean;
      cover?: number;
    } {
      if (this.highland) {
        if (this.inside({ x, y }, this.highland.platform))
          return {
            speed: 1,
            range: 1,
            rangeBonus: this.highland.rangeBonus,
            charge: false,
            cover: this.highland.cover,
          };
        if (this.highland.ramps.some((r) => this.inside({ x, y }, r)))
          return { speed: this.highland.rampSpeed, range: 1, charge: false };
      }
      return (
        this.definition.zones.find(
          (z) =>
            x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height,
        ) ?? { speed: 1, range: 1, charge: true }
      );
    }
    attackRange(
      unit: Pick<Soldier, "x" | "y" | "kind" | "stats">,
      base = unit.stats.range,
    ): number {
      if (unit.kind !== "archer") return base;
      const effect = this.sample(unit.x, unit.y);
      return base * effect.range + (effect.rangeBonus ?? 0);
    }
    waypoint(from: Point, to: Point, radius = 6): Point {
      if (this.highland) return this.canMove(from, to, radius) ? to : from;
      for (const o of this.definition.obstacles) {
        const crosses =
          Math.min(from.y, to.y) < o.y + o.height + radius &&
          Math.max(from.y, to.y) > o.y - radius;
        if (!crosses) continue;
        // Retain a reachable approach lane instead of sending both wings to one pixel.
        const laneX = this.slot({ x: to.x, y: o.y + o.height / 2 }, radius + 8).x;
        if (from.x < o.x + o.width + radius && from.x > o.x - radius) {
          return {
            x: laneX,
            y: from.y < o.y ? o.y - radius - 8 : o.y + o.height + radius + 8,
          };
        }
        if (to.x < o.x + o.width + radius && to.x > o.x - radius)
          return { x: laneX, y: to.y };
      }
      return to;
    }
    private inside(
      p: Point,
      r: { x: number; y: number; width: number; height: number },
    ): boolean {
      return (
        p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
      );
    }
    elevation(p: Point): number {
      if (!this.highland) return 0;
      if (this.inside(p, this.highland.platform)) return this.highland.height;
      const ramp = this.highland.ramps.find((r) => this.inside(p, r));
      if (ramp && rules.rampAssault) {
        const forward = ramp.exit.y > ramp.entry.y;
        const foot = forward ? ramp.y : ramp.y + ramp.height;
        const top = this.highland.platform.y + (forward ? 0 : this.highland.platform.height);
        return Math.max(0, Math.min(1, (p.y - foot) / (top - foot))) * this.highland.height;
      }
      return ramp
        ? Math.max(0, Math.min(1, (p.y - ramp.y) / ramp.height)) *
            this.highland.height
        : 0;
    }
    canMove(from: Point, to: Point, radius: number): boolean {
      return this.navigation.clear(from, to, radius);
    }
    canAttack(source: Point, target: Point, ranged: boolean): boolean {
      if (!this.highland)
        return (
          (ranged ? rules.engagement !== "v1" : !this.blockMeleeThroughObstacles) ||
          this.definition.obstacles.length === 0 ||
          this.canMove(source, target, 0)
        );
      if (!ranged)
        return (
          Math.abs(this.elevation(source) - this.elevation(target)) <=
            H.meleeHeightTolerance &&
          !this.definition.obstacles.some((o) =>
            segmentInterval(source, target, o),
          )
        );
      return this.canArrowTravel(source, target);
    }
    canArrowTravel(source: Point, target: Point, until = 1): boolean {
      if (!this.highland) return rules.engagement !== "v1" || this.canAttack(source, target, true);
      const body = segmentInterval(source, target, this.highland.platform);
      const start = this.elevation(source) + H.archerEyeHeight,
        end = this.elevation(target) + H.targetHeight;
      const arc = arrowArcHeight(source, target);
      const clears = (hit: [number, number], height: number) =>
        hit[0] >= until ||
        Math.min(
          arrowHeight(start, end, arc, hit[0]),
          arrowHeight(start, end, arc, Math.min(until, hit[1])),
        ) > height;
      if (body && !clears(body, this.highland.height)) return false;
      if (!this.isFree(source, 0) || (until >= 1 && !this.isFree(target, 0)))
        return false;
      return !this.definition.obstacles.some((o) => {
        const hit = segmentInterval(source, target, o);
        return hit && !clears(hit, this.highland!.wallHeight);
      });
    }
    private inWorld(point: Point, radius: number): boolean {
      return (
        point.x >= radius + 10 &&
        point.x <= this.world.width - radius - 10 &&
        point.y >= radius + 10 &&
        point.y <= this.world.height - radius - 10
      );
    }
    isFree(point: Point, radius: number): boolean {
      return (
        this.inWorld(point, radius) &&
        !this.definition.obstacles.some(
          (o) =>
            point.x > o.x - radius &&
            point.x < o.x + o.width + radius &&
            point.y > o.y - radius &&
            point.y < o.y + o.height + radius,
        )
      );
    }
    slot(point: Point, radius: number): Point {
      let x = Math.max(
        radius + 10,
        Math.min(this.world.width - radius - 10, point.x),
      );
      const y = Math.max(
        radius + 10,
        Math.min(this.world.height - radius - 10, point.y),
      );
      for (const o of this.definition.obstacles)
        if (
          y > o.y - radius &&
          y < o.y + o.height + radius &&
          x > o.x - radius &&
          x < o.x + o.width + radius
        )
          x = o.x < this.world.width / 2 ? o.x + o.width + radius : o.x - radius;
      return { x, y };
    }
    formationSlot(
      point: Point,
      slotX: number,
      clearance: number,
      radius: number,
    ): Point {
      if (!this.definition.obstacles.length) return this.slot(point, radius);
      if (
        this.highland &&
        point.x >= this.highland.platform.x &&
        point.x <= this.highland.platform.x + this.highland.platform.width
      ) {
        const ramp = this.highland.ramps
          .filter((r) => point.y >= Math.min(r.y, r.exit.y) - radius &&
            point.y <= (r.entry.y < r.exit.y ? r.exit.y : r.y + r.height) + radius)
          .sort(
            (a, b) =>
              Math.abs(a.entry.x - point.x) - Math.abs(b.entry.x - point.x),
          )[0];
        if (ramp) {
          // Compress the row at the actual opening, not against opposite wall faces.
          const span = Math.max(
            0,
            Math.min(
              clearance - radius,
              ramp.width / 2 - radius - B.steeringClearance,
            ),
          );
          const scale = Math.min(1, span / Math.max(radius, clearance - radius));
          const center = Math.max(
            ramp.x + radius + span,
            Math.min(ramp.x + ramp.width - radius - span, point.x - slotX),
          );
          return { x: center + slotX * scale, y: point.y };
        }
      }
      // Move the row's center away from a wall; clamping each soldier independently
      // would give multiple columns the identical destination at the bridge edge.
      const center = this.slot({ x: point.x - slotX, y: point.y }, clearance);
      return this.slot({ x: center.x + slotX, y: point.y }, radius);
    }
    private stopAtClearEdge(unit: Soldier, from: Point): void {
      const to = { x: unit.x, y: unit.y };
      let low = 0, high = 1;
      for (let i = 0; i < 12; i++) {
        const t = (low + high) / 2;
        const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
        if (this.canMove(from, p, unit.stats.radius)) low = t;
        else high = t;
      }
      unit.x = from.x + (to.x - from.x) * low;
      unit.y = from.y + (to.y - from.y) * low;
    }
    constrain(unit: Soldier, from?: Point): void {
      const r = unit.stats.radius;
      if (this.traversal?.passage && !this.highland && this.inWorld(unit, r)) {
        const bounds = this.obstacleBounds;
        const x = from?.x ?? unit.prevX, y = from?.y ?? unit.prevY;
        // All three poses share a half-plane outside every padded obstacle.
        // No constrained segment or pair displacement can intersect a wall.
        if (!bounds ||
            Math.max(unit.x, unit.prevX, x) <= bounds.left - r ||
            Math.min(unit.x, unit.prevX, x) >= bounds.right + r ||
            Math.max(unit.y, unit.prevY, y) <= bounds.top - r ||
            Math.min(unit.y, unit.prevY, y) >= bounds.bottom + r) return;
      }
      if (this.traversal?.sweptTerrain && this.definition.obstacles.length) {
        const start = { x: unit.prevX, y: unit.prevY };
        const origin = from ?? start;
        const radius = unit.stats.radius;
        if (this.isFree(origin, radius) && !this.canMove(origin, unit, radius))
          this.stopAtClearEdge(unit, origin);
        if (from && this.isFree(start, radius) && !this.canMove(start, unit, radius)) {
          // Prefer the last valid pose over an across-corner projection.
          unit.x = origin.x;
          unit.y = origin.y;
        }
      }
      if (
        this.highland &&
        this.isFree({ x: unit.prevX, y: unit.prevY }, unit.stats.radius) &&
        !this.canMove({ x: unit.prevX, y: unit.prevY }, unit, unit.stats.radius)
      ) {
        this.stopAtClearEdge(unit, { x: unit.prevX, y: unit.prevY });
      }
      unit.x = Math.max(r + 10, Math.min(this.world.width - r - 10, unit.x));
      unit.y = Math.max(r + 10, Math.min(this.world.height - r - 10, unit.y));
      let projected = false;
      for (const o of this.definition.obstacles) {
        if (
          unit.x <= o.x - r ||
          unit.x >= o.x + o.width + r ||
          unit.y <= o.y - r ||
          unit.y >= o.y + o.height + r
        )
          continue;
        const distances = [
          unit.x - o.x + r,
          o.x + o.width + r - unit.x,
          unit.y - o.y + r,
          o.y + o.height + r - unit.y,
        ];
        const edge = distances.indexOf(Math.min(...distances));
        const x = edge === 0 ? o.x - r : edge === 1 ? o.x + o.width + r : unit.x;
        const y = edge === 2 ? o.y - r : edge === 3 ? o.y + o.height + r : unit.y;
        projected = true;
        if (this.keepObstacleExitBounded && !this.inWorld({ x, y }, r)) break;
        unit.x = x;
        unit.y = y;
      }
      if (this.keepObstacleExitBounded && projected && !this.isFree(unit, r)) {
        // An edge joined to the wall is not an exit. Use only this tick's legal segment.
        const origin = { x: unit.prevX, y: unit.prevY };
        if (this.isFree(origin, r)) this.stopAtClearEdge(unit, origin);
      }
    }
  }

  return { BattleTerrain };
}

export type BattleTerrain = InstanceType<ReturnType<typeof createTerrain>["BattleTerrain"]>;
