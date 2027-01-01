import RBush from "rbush";
import type { Soldier, Team, UnitKind } from "./domain";
import type { BattleRules } from "./rules";

export function createSpatialIndex(
  rules: BattleRules,
) {
  const { balance: B } = rules;

  interface Item {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    unit: Soldier;
  }

  type MovementState = Pick<Soldier,
    "x" | "y" | "target" | "prevX" | "prevY" | "moving" | "intendedTravel" |
    "facing" | "chargeGoal" | "mountedTurn" | "movementWait" | "movementIntent" |
    "chargeSpent" | "chargeArmed">;

  function copyMovement(to: MovementState, from: MovementState) {
    to.x = from.x;
    to.y = from.y;
    to.target = from.target;
    to.prevX = from.prevX;
    to.prevY = from.prevY;
    to.moving = from.moving;
    to.intendedTravel = from.intendedTravel;
    to.facing = from.facing;
    to.chargeGoal = from.chargeGoal;
    to.mountedTurn = from.mountedTurn;
    to.movementWait = from.movementWait;
    to.movementIntent = from.movementIntent;
    to.chargeSpent = from.chargeSpent;
    to.chargeArmed = from.chargeArmed;
  }

  class SpatialIndex {
    private readonly claims = new Uint16Array(B.capacity * 2 + 1);
    prepareTargetClaims(units: readonly Soldier[]): void {
      this.claims.fill(0);
      for (const u of units)
        if (u.hp > 0 && u.target >= 0) this.claims[u.target]++;
    }
    targetClaims(id: number): number {
      return this.claims[id] ?? 0;
    }
    private staging = false;
    private readonly pending: MovementState[] = [];

    // Keep the same Soldier references in the tree, store and squad lists.
    // Each actor can update itself, but the next actor sees the original
    // coordinates and lock. Publish the batch before physical separation.
    *movementActors(units: readonly Soldier[]): Generator<Soldier> {
      if (this.staging) throw new Error("Nested movement");
      const before = {} as MovementState;
      this.staging = true;
      try {
        for (const u of units) {
          copyMovement(before, u);
          try {
            yield u;
            copyMovement(this.pending[u.id] ??= {} as MovementState, u);
          } finally {
            copyMovement(u, before);
          }
        }
        for (const u of units) copyMovement(u, this.pending[u.id]);
        this.prepareTargetClaims(units);
      } finally {
        this.staging = false;
      }
    }

    changeTarget(unit: Soldier, target: number): void {
      if (this.staging) {
        unit.target = target;
        return;
      }
      if (unit.target === target) return;
      if (unit.target >= 0 && this.claims[unit.target] > 0)
        this.claims[unit.target]--;
      if (target >= 0) this.claims[target]++;
      unit.target = target;
    }
    private readonly trees = [new RBush<Item>(16), new RBush<Item>(16)];
    private readonly entries: Item[] = [];
    rebuild(units: readonly Soldier[]): void {
      const sides: [Item[], Item[]] = [[], []];
      for (const u of units) {
        if (u.hp <= 0) continue;
        const item = (this.entries[u.id] ??= {
          minX: 0,
          minY: 0,
          maxX: 0,
          maxY: 0,
          unit: u,
        });
        item.minX = u.x - u.stats.radius;
        item.maxX = u.x + u.stats.radius;
        item.minY = u.y - u.stats.radius;
        item.maxY = u.y + u.stats.radius;
        sides[u.team].push(item);
      }
      for (const team of [0, 1] as const)
        this.trees[team].clear().load(sides[team]);
    }
    nearby(
      x: number,
      y: number,
      radius: number,
      team: Team,
      output: Soldier[] = [],
    ): Soldier[] {
      output.length = 0;
      for (const item of this.nearbyEntries(x,y,radius,team)) output.push(item.unit);
      return output;
    }
    // Preserve RBush result order for physical separation. Bounds belong to
    // the last rebuild, while the referenced soldier may already have moved.
    nearbyEntries(x:number,y:number,r:number,team:Team) {
      return this.trees[team].search({minX:x-r,maxX:x+r,minY:y-r,maxY:y+r});
    }
    someBody(x:number,y:number,r:number,test:(u:Soldier)=>boolean){
      for(const team of [0,1] as const)
        for(const item of this.nearbyEntries(x,y,r,team))if(test(item.unit))return true;
      return false;
    }
    // For a batch of tightly clustered probes, search each tree once.
    // Keep the index snapshot bounds, even if a soldier has since moved.
    localBodies(x: number, y: number, radius: number) {
      const box = { minX: x-radius, maxX: x+radius, minY: y-radius, maxY: y+radius };
      return this.trees[0].search(box).concat(this.trees[1].search(box));
    }
    nearest(
      unit: Soldier,
      radius: number,
      preferArchers = false,
      onlyKind?: UnitKind,
    ): Soldier | undefined {
      let best: Soldier | undefined;
      let score = Infinity;
      for (const item of this.trees[unit.team === 0 ? 1 : 0].search({
        minX: unit.x - radius,
        maxX: unit.x + radius,
        minY: unit.y - radius,
        maxY: unit.y + radius,
      })) {
        const other = item.unit;
        if (other.hp <= 0 || (onlyKind && other.kind !== onlyKind)) continue;
        const dx = other.x - unit.x,
          dy = other.y - unit.y;
        const squaredDistance = dx * dx + dy * dy;
        const weight = preferArchers && other.kind === "archer" ? 0.75 : 1;
        const candidate = squaredDistance * weight * weight;
        if (squaredDistance <= radius * radius && candidate < score) {
          best = other;
          score = candidate;
        }
      }
      return best;
    }
  }

  return { SpatialIndex };
}

export type SpatialIndex = InstanceType<ReturnType<typeof createSpatialIndex>["SpatialIndex"]>;
