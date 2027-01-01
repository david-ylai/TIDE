import type { Point } from "../domain";
import type { CastleSize, SiegeSoldier, WallSection } from "./siege-config";
import { SiegeAssault, type LadderSite, type SiegeFrame } from "./siege-ladder";
import { SiegeEngines, type Body, type Engine, type Structure, collapseTicks } from "./siege-engine";
import { PassageRouter, type Entrant, type Passage } from "./siege-routing";
import { wallOrders, type WallActor } from "./siege-wall";

export type FrontFrame = Omit<SiegeFrame, "defended" | "collapsed" | "gateDestroyed" | "passableBreach"> & {
  wall: readonly WallActor[];
  engines: readonly Engine[];
  bodies: readonly Body[];
  clear: (engine: Engine, aim: Point) => boolean;
  passages: readonly Passage[];
  entrants: readonly Entrant[];
};

// Map adapter boundary. Resolve damage between impacts() and orders() for simultaneous casualties.
export class SiegeFront {
  readonly assault: SiegeAssault;
  readonly weapons: SiegeEngines;
  private readonly router = new PassageRouter();
  private pending?: ReturnType<SiegeEngines["impacts"]> & {tick:number};

  constructor(private readonly size: CastleSize, defenders: number, sections: readonly WallSection[],
    attackers: readonly SiegeSoldier[], private readonly sites: readonly LadderSite[], objects: readonly Structure[]) {
    if (objects.some(o => o.kind === "wall" && !sections.some(s => s.id === o.id)))
      throw new Error("A destructible wall needs a matching section");
    this.assault = new SiegeAssault(size,defenders,sections,attackers,sites);
    this.weapons = new SiegeEngines(objects);
  }

  impacts(tick: number, bodies: readonly Body[]) {
    if (this.pending) throw new Error("Missing siege orders for previous tick");
    const hits = this.weapons.impacts(tick,bodies);
    this.pending = {...hits,tick};
    return hits;
  }

  orders(f: FrontFrame) {
    const hits = this.pending;
    if (!hits || hits.tick !== f.tick) throw new Error("Resolve this tick's impacts first");
    const defended = new Set<string>();
    for (const a of f.wall) {
      if (!a.defender || a.section === undefined) continue;
      if (a.kind !== "archer") throw new Error("Only defending archers may occupy the wall");
      defended.add(a.section);
    }
    const committed = new Set(f.entrants.filter(u => u.inside !== undefined ||
      u.exited !== undefined || u.engaged).map(u => u.id));
    const actors = f.wall.filter(a => a.defender || (f.alive.has(a.id) && !f.paused.has(a.id) &&
      (!committed.has(a.id) || f.onWall.has(a.id))));
    const ground = actors.filter(a => !a.defender && a.kind === "archer" && !f.onWall.has(a.id));
    const support = wallOrders(this.size,ground.map(a=>({...a,section:undefined})),new Set(),hits.collapsed);
    const requests = f.requests.filter(r=>!committed.has(r.id) && support.get(r.id)?.action !== "melee")
      .map(r => ({...r,shooting:r.shooting || support.get(r.id)?.action === "shoot"}));
    const sites = new Map(f.sites);
    for (const [id,site] of sites) {
      if (site.builders) sites.set(id,{...site,builders:site.builders.filter(b=>!committed.has(b.id))});
    }
    const breach = f.passages.some(p => !p.gate && !p.blocked && p.width > 0 && hits.breaches.has(p.id));
    const step = this.assault.update({...f,sites,requests,defended,collapsed:hits.collapsed,
      passableBreach:breach,gateDestroyed:hits.gateDestroyed,
      breakthroughPossible:f.breakthroughPossible || hits.collapsing});
    const busy = new Set<number>([...step.dropAtBreach.keys(),...step.assignments.keys()]);
    for (const group of step.builders.values()) for (const id of group) busy.add(id);
    for (const s of this.sites) {
      const status = this.assault.status(s.id);
      for (const rider of status?.climbing ?? []) busy.add(rider.id);
    }
    const wall = wallOrders(this.size,actors.filter(a => !busy.has(a.id)).map(a => a.defender ? a :
      {...a,section:step.landed.get(a.id) ?? f.onWall.get(a.id)}),
      step.gate.controlled,hits.collapsed,step.gate.open);
    const fire = this.weapons.fire(step.gate.open,f.engines,f.bodies,f.clear);
    const lanes = f.passages.map(p => {
      const state = this.weapons.status(p.id);
      if (state?.passableAt !== undefined && state.passableAt > f.tick)
        return {...p,predictedBreak:state.passableAt};
      const at = state?.predictedBreak;
      return at === undefined ? p : {...p,predictedBreak:at+(p.gate ? 0 : collapseTicks)};
    });
    const movers = f.entrants.filter(u => f.alive.has(u.id) && !busy.has(u.id) &&
      !f.paused.has(u.id) && wall.get(u.id)?.action !== "melee" &&
      !step.landed.has(u.id) && !f.onWall.has(u.id)).map(u => ({
        ...u,shooting:u.shooting || wall.get(u.id)?.action === "shoot"
      }));
    const routes = this.router.plan(f.tick,step.gate.open,hits.breaches,lanes,movers);
    // The router owns ground movement. A shoot order only holds position for the bow AI.
    for (const [id,route] of routes) if (route.action !== "shoot") wall.delete(id);
    this.pending = undefined;
    return {...step,wall,fire,routes,busy};
  }
}
