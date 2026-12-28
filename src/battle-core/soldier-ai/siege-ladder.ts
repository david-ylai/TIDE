import {
  checkTick, formationOf, isFoot, ladderBudget, siegeRules as rules,
  type CastleSize, type WallSection, type Regiment, type SiegeSoldier
} from "./siege-config";
import { SiegeGate, type GateFacts } from "./siege-gate";

export interface LadderSite {
  id: string;
  section: string;
  // Coordinates in soldier diameters. Adjacent sites may span section boundaries.
  x: number;
  y: number;
  heightInSoldiers: number;
}

export interface SiteChoice {
  site: string;
  // Normalized costs, 0 best, 1 worst.
  travel: number; defense: number; congestion: number;
  crowding: number; danger: number; detour: number;
}

function cost(c: SiteChoice) {
  return 30*c.travel + 20*c.defense + 20*c.congestion + 15*c.crowding + 10*c.danger + 5*c.detour;
}

interface Line {
  site: LadderSite;
  owner: Regiment;
  work: number;
  queue: number[];
  riders: { id: number; progress: number }[];
  lastStart: number;
}

export interface SiteFrame {
  // Free melee within reach, excluding stunned, knocked back or threatened builders.
  builders?: readonly { id: number; distance: number }[];
  // Set only for a reserved, unobstructed landing spot.
  exitFree?: boolean;
  // Remaining travel + congestion + danger cost via gate, expressed in ticks.
  gateCost?: number;
  supportNeeded?: boolean;
}

export interface LadderRequest {
  id: number;
  // Only reachable ladder bases. A soldier must arrive before boarding.
  routes: readonly { site: string; travel: number; danger: number }[];
  shooting?: boolean;
}

export interface SiegeFrame extends Omit<GateFacts, "footOnWall"> {
  alive: ReadonlySet<number>;
  onWall: ReadonlyMap<number, string>;
  paused: ReadonlySet<number>;
  sites: ReadonlyMap<string, SiteFrame>;
  requests: readonly LadderRequest[];
  // Explicit cancellation of queued orders. Already climbing soldiers finish.
  cancel?: ReadonlySet<number>;
}

const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const ready = (line: Line) => line.work >= rules.work;
const fit = (line: Line) => Math.min(rules.capacity, Math.floor(line.site.heightInSoldiers));

// One instance per battle. The adapter owns geometry, damage and living rosters.
export class SiegeAssault {
  private readonly gate: SiegeGate;
  private previous?: number;
  private readonly units = new Map<number, SiegeSoldier>();
  private readonly initial = new Map<Regiment, number>();
  private readonly anchors = new Map<string, LadderSite>();
  private readonly lines = new Map<string, Line>();
  private readonly broken = new Set<string>();
  private readonly duration: number;

  constructor(size: CastleSize, defenders: number, sections: readonly WallSection[],
    attackers: readonly SiegeSoldier[], sites: readonly LadderSite[]) {
    this.gate = new SiegeGate(defenders, sections);
    this.duration = rules.climb[size];
    for (const u of attackers) {
      if (this.units.has(u.id)) throw new Error("Duplicate attacker");
      this.units.set(u.id, { ...u });
      const owner = formationOf(u);
      this.initial.set(owner, (this.initial.get(owner) ?? 0) + 1);
    }
    for (const site of sites) {
      if (!sections.some(s => s.id === site.section) || !site.id || this.anchors.has(site.id) ||
          ![site.x, site.y, site.heightInSoldiers].every(Number.isFinite) || site.heightInSoldiers < 1)
        throw new Error("Invalid ladder site");
      this.anchors.set(site.id, { ...site });
    }
  }

  // Pass legal sites only. Reservations prevent two formations building on top of each other.
  reserve(owner: Regiment, choices: readonly SiteChoice[]) {
    const owned = [...this.lines.values()].filter(l => l.owner === owner);
    if (owned.length >= ladderBudget(this.initial.get(owner) ?? 0)) return;
    if (![...this.units.values()].some(u => formationOf(u) === owner && isFoot(u.kind))) return;
    const ranked = [...choices].sort((a,b) => cost(a)-cost(b) || compareId(a.site, b.site));
    for (const c of ranked) {
      const s = this.anchors.get(c.site);
      if (!s || this.broken.has(s.section)) continue;
      if ([...this.lines.values()].some(l => Math.hypot(s.x-l.site.x, s.y-l.site.y) < 2)) continue;
      this.lines.set(s.id, { site: s, owner, work: 0, queue: [], riders: [], lastStart: -Infinity });
      return s.id;
    }
  }

  defenderOrder(kind: SiegeSoldier["kind"], inRange: boolean) {
    return this.gate.defenderOrder(kind, inRange);
  }

  status(site: string) {
    const l = this.lines.get(site);
    if (!l) return;
    return { owner: l.owner, complete: ready(l), fraction: l.work / rules.work,
      queue: [...l.queue], climbing: l.riders.map(r => ({ id: r.id, fraction: r.progress / this.duration })) };
  }

  private advance(line: Line, f: SiegeFrame, landed: Map<number,string>) {
    line.riders = line.riders.filter(r => f.alive.has(r.id));
    let ceiling = this.duration;
    const gap = Math.ceil(this.duration / line.site.heightInSoldiers);
    let moved = false;
    for (const r of line.riders) {
      if (!f.paused.has(r.id) && r.progress < ceiling) {
        r.progress++;
        moved = true;
      }
      ceiling = r.progress - gap;
    }
    if (line.riders[0]?.progress === this.duration && !f.paused.has(line.riders[0].id) &&
        f.sites.get(line.site.id)?.exitFree) {
      const first = line.riders.shift()!;
      landed.set(first.id, line.site.section);
    }
    return moved;
  }

  private build(l: Line, frame: SiteFrame, busy: Set<number>, alive: ReadonlySet<number>) {
    const available = [...(frame.builders ?? [])].filter(b => {
      const u = this.units.get(b.id);
      return u && isFoot(u.kind) && formationOf(u) === l.owner && alive.has(u.id) && !busy.has(u.id);
    });
    const officer = (id: number) => Number(this.units.get(id)?.role === "officer");
    available.sort((a,b) => officer(a.id)-officer(b.id) || a.distance-b.distance || a.id-b.id);
    const builders: number[] = [];
    for (const b of available) {
      if (busy.has(b.id)) continue;
      busy.add(b.id);
      builders.push(b.id);
      if (builders.length === rules.builders) break;
    }
    l.work = Math.min(rules.work, l.work + builders.length);
    return builders;
  }

  private spacing(l: Line) {
    return Math.max(rules.spacing, Math.ceil(this.duration / l.site.heightInSoldiers));
  }

  private board(l: Line, tick: number, arrived: ReadonlySet<number>) {
    const first = l.queue[0];
    if (first === undefined || !arrived.has(first) || l.riders.length >= fit(l) ||
        tick - l.lastStart < this.spacing(l) || l.riders[0]?.progress === this.duration) return;
    const tail = l.riders.at(-1);
    if (tail && tail.progress < Math.ceil(this.duration / l.site.heightInSoldiers)) return;
    l.queue.shift();
    l.riders.push({ id: first, progress: 0 });
    l.lastStart = tick;
  }

  update(f: SiegeFrame) {
    checkTick(f.tick, this.previous);
    const ordered = new Set(f.requests.map(r => r.id));
    if (ordered.size !== f.requests.length) throw new Error("Duplicate ladder order");
    this.previous = f.tick;
    const landed = new Map<number,string>();
    const dropAtBreach = new Map<number,string>();
    const live = new Set<Regiment>();
    for (const id of f.alive) {
      const unit = this.units.get(id);
      if (unit) live.add(formationOf(unit));
    }
    let climbing = false;
    for (const section of f.collapsed) this.broken.add(section);
    for (const [site,l] of this.lines) {
      if (this.broken.has(l.site.section)) {
        for (const r of l.riders) if (f.alive.has(r.id)) dropAtBreach.set(r.id, l.site.section);
        this.lines.delete(site);
      } else if (!live.has(l.owner) && !ready(l)) this.lines.delete(site);
      else if (this.advance(l, f, landed)) climbing = true;
    }

    const footOnWall = new Map<number,string>();
    const busy = new Set<number>([...f.paused, ...dropAtBreach.keys()]);
    for (const [id, section] of [...f.onWall, ...landed]) {
      busy.add(id);
      const u = this.units.get(id);
      if (u && f.alive.has(id) && isFoot(u.kind)) footOnWall.set(id, section);
    }
    const gate = this.gate.update({ ...f, collapsed: this.broken, footOnWall,
      breakthroughPossible: f.breakthroughPossible || climbing || landed.size > 0 });
    const assignments = new Map<number,string>();
    const builders = new Map<string,number[]>();
    for (const l of this.lines.values()) {
      for (const r of l.riders) busy.add(r.id);
      l.queue = l.queue.filter(id => {
        const u = this.units.get(id)!;
        return ordered.has(id) && f.alive.has(id) && !busy.has(id) && !f.cancel?.has(id) &&
          (u.kind !== "archer" || gate.controlled.has(l.site.section));
      });
      for (const id of l.queue) assignments.set(id,l.site.id);
    }
    const occupied = new Set([...busy, ...assignments.keys()]);
    for (const [site,l] of this.lines) {
      if (ready(l)) continue;
      const frame = f.sites.get(site) ?? {};
      const progress = l.work / rules.work;
      const eta = Math.ceil((rules.work-l.work)/rules.builders) + this.duration;
      if (gate.open && !frame.supportNeeded && progress <= .7 &&
          (frame.gateCost ?? Infinity) < eta) {
        this.lines.delete(site);
        continue;
      }
      const selected = this.build(l, frame, occupied, f.alive);
      builders.set(site, selected);
      for (const id of selected) busy.add(id);
    }

    const arrived = new Set<number>();
    const archerRank = (id: number) => Number(this.units.get(id)?.kind === "archer");
    const requests = [...f.requests].sort((a,b) => {
      return archerRank(a.id)-archerRank(b.id) || (a.id-b.id);
    });
    for (const { id, routes, shooting } of requests) {
      const u = this.units.get(id);
      if (!u || !f.alive.has(id) || busy.has(id) || f.cancel?.has(id)) continue;
      const old = assignments.get(id);
      const current = old === undefined ? undefined : this.lines.get(old);
      const options = routes.flatMap(route => {
        const l = this.lines.get(route.site);
        if (!l || !ready(l)) return [];
        if (u.kind === "archer") {
          if (shooting || !gate.controlled.has(l.site.section)) return [];
        } else if (!isFoot(u.kind) || (live.has(l.owner) && formationOf(u) !== l.owner)) return [];
        const ahead = l === current ? l.queue.indexOf(id) : l.queue.length;
        const head = l.riders[0];
        const blocked = head?.progress === this.duration;
        const clear = blocked ? this.duration : head && l.riders.length >= fit(l) ?
          this.duration - head.progress : 0;
        const wait = Math.max(clear, l.lastStart + this.spacing(l) - f.tick) + ahead * this.spacing(l);
        const eta = Math.max(route.travel, wait) + this.duration + route.danger;
        return [{ l, eta, travel: route.travel, full: ahead >= rules.queueLimit }];
      });
      options.sort((a,b) => Number(a.full)-Number(b.full) || a.eta-b.eta ||
        compareId(a.l.site.id, b.l.site.id));
      const prior = options.find(o => o.l === current);
      let best = options[0];
      if (prior && (prior.l.queue.indexOf(id) < rules.protectedQueue ||
          prior.eta-best.eta <= rules.switchGain)) best = prior;
      if (current && current !== best?.l) {
        current.queue.splice(current.queue.indexOf(id),1);
        assignments.delete(id);
      }
      if (!best) continue;
      if (current !== best.l) best.l.queue.push(id);
      assignments.set(id,best.l.site.id);
      if (best.travel === 0) arrived.add(id);
    }
    for (const l of this.lines.values()) {
      // Within each class keep FIFO at the base. Travellers never block the ladder.
      const rank = (id: number) => (arrived.has(id) ? 0 : 2) + archerRank(id);
      l.queue.sort((a,b) => rank(a)-rank(b));
      this.board(l, f.tick, arrived);
    }
    return { gate, landed, dropAtBreach, assignments, builders, climbing };
  }
}
