import type { UnitKind } from "../domain";
import { checkTick, siegeRules as rules, type WallSection } from "./siege-config";

export interface GateFacts {
  tick: number;
  // One entry per living, landed attacking foot soldier. Keyed by soldier ID.
  footOnWall: ReadonlyMap<number, string>;
  defended: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  gateDestroyed: boolean;
  passableBreach: boolean;
  breakthroughPossible: boolean;
  combatPossible: boolean;
}

type Reason = "climb" | "control" | "destroyed" | "sortie";

export class SiegeGate {
  private readonly lengths = new Map<string, number>();
  private readonly since = new Map<string, number>();
  private readonly total: number;
  readonly required: number;
  private previous?: number;
  private preparing?: number;
  private reason?: Reason;

  constructor(initialDefenders: number, sections: readonly WallSection[]) {
    if (!Number.isSafeInteger(initialDefenders) || initialDefenders < 0)
      throw new RangeError("Invalid defender count");
    this.required = Math.ceil(initialDefenders * rules.landedPercent / 100);
    for (const { id, length } of sections) {
      if (!id || this.lengths.has(id) || !Number.isFinite(length) || length <= 0)
        throw new RangeError("Invalid wall section");
      this.lengths.set(id, length);
    }
    this.total = sections.reduce((sum, s) => sum + s.length, 0);
  }

  update(f: GateFacts) {
    checkTick(f.tick, this.previous);
    this.previous = f.tick;
    const counts = new Map<string, number>();
    let landed = 0;
    for (const section of f.footOnWall.values()) {
      if (!this.lengths.has(section) || f.collapsed.has(section)) continue;
      counts.set(section, (counts.get(section) ?? 0) + 1);
      landed++;
    }
    // Keep measuring control even after opening. Archers require a safe section.
    const controlled = new Set<string>();
    let heldLength = 0, pendingLength = 0;
    for (const [id, length] of this.lengths) {
      if ((counts.get(id) ?? 0) < rules.occupiers || f.defended.has(id)) {
        this.since.delete(id);
        continue;
      }
      pendingLength += length;
      const start = this.since.get(id) ?? f.tick;
      this.since.set(id, start);
      if (f.tick - start >= rules.holdTicks) {
        controlled.add(id);
        heldLength += length;
      }
    }
    const target = this.total * rules.controlPercent;
    const canCapture = this.total > 0 && pendingLength * 100 >= target;
    if (!this.reason) {
      if (f.gateDestroyed) this.reason = "destroyed";
      else if (landed >= this.required) this.reason = "climb";
      else if (this.total > 0 && heldLength * 100 >= target)
        this.reason = "control";
      else if (!f.passableBreach && !f.breakthroughPossible && !f.combatPossible && !canCapture) {
        this.preparing ??= f.tick;
        if (f.tick - this.preparing >= rules.sortieTicks) this.reason = "sortie";
      } else this.preparing = undefined;
    }
    const open = this.reason !== undefined;
    return {
      open, reason: this.reason, required: this.required, landed, controlled, heldLength,
      releaseCavalry: open || f.passableBreach, sortie: this.reason === "sortie",
      preparingSortie: !open && this.preparing !== undefined
    };
  }

  defenderOrder(kind: UnitKind, inRange: boolean) {
    if (this.reason !== "sortie") return "normal";
    return kind === "archer" ? inRange ? "support" : "follow" : "advance";
  }
}
