import type { Point, Soldier } from "./domain";
import type { RejoinRules } from "./front-rejoin";

export interface DynamicFrontageRules {
  readonly reconsiderSeconds: number;
  readonly turnDot: number;
  readonly recovery?: { readonly rescan: number; readonly reposition: number; readonly release: number };
  readonly continuousSupport?: true;
  readonly rejoin?: RejoinRules;
}
type Bearing = { forward: Point; focus: number; next: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The bearing shapes local movement only; individual weapon targeting stays radial. */
export class FrontBearing {
  private readonly bearings = new Map<number, Bearing>();
  constructor(private readonly rules: DynamicFrontageRules) {}

  forget(id: number) { this.bearings.delete(id); }

  update(id: number, own: Point, foes: readonly Soldier[], initial: Point, time: number) {
    const old = this.bearings.get(id);
    const byDistance = [...foes].sort((a, b) => distance(a, own) - distance(b, own) || a.id - b.id);
    const nearest = byDistance[0];
    if (!nearest) { this.forget(id); return { forward: initial, changed: !!old }; }
    const incumbent = old && byDistance.find(foe => foe.squad === old.focus);
    if (old && incumbent && time < old.next) return { forward: old.forward, changed: false };
    const focus = incumbent && distance(incumbent, own) < distance(nearest, own) + 12 ? incumbent : nearest;
    const sample = byDistance.filter(foe => foe.squad === focus.squad && distance(foe, focus) <= 31).slice(0, 8);
    const aim = sample.reduce((p, foe) => ({ x: p.x + foe.x / sample.length, y: p.y + foe.y / sample.length }), { x: 0, y: 0 });
    const d = distance(own, aim);
    const proposed = d < 3 ? initial : { x: (aim.x - own.x) / d, y: (aim.y - own.y) / d };
    const previous = old?.forward ?? initial;
    const changed = previous.x * proposed.x + previous.y * proposed.y < this.rules.turnDot;
    const forward = changed ? proposed : previous;
    this.bearings.set(id, { forward, focus: focus.squad, next: time + this.rules.reconsiderSeconds });
    return { forward, changed };
  }
}
