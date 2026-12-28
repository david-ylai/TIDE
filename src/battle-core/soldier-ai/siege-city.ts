import type { Point, Rect, UnitKind } from "../domain";
import type { BattleRules } from "../rules";
import { createArrowTrajectory } from "../arrow-trajectory";
import { createTerrainNavigation } from "../terrain-navigation";
import type { Regiment } from "./siege-config";

export interface StreetPoint extends Point { z: number }
export interface StreetNode extends StreetPoint { id: string; section?: string }
export interface StreetLink {
  id: string;
  from: string;
  to: string;
  width: number;
  stairs?: boolean;
  gate?: boolean;
  breach?: string;
}
export interface CityMap {
  nodes: readonly StreetNode[];
  links: readonly StreetLink[];
  buildings: readonly (Rect & { roof: number; decoration?: boolean })[];
}
export interface StreetState {
  open: boolean;
  controlled?: ReadonlySet<string>;
  loosenRanks?: boolean;
  breaches: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  blocked: ReadonlySet<string>;
  // Available width after subtracting those already on a link.
  free: ReadonlyMap<string,number>;
}
export interface Walker {
  kind: UnitKind | "engine";
  width: number;
  defender: boolean;
}
export interface CityActor extends Walker {
  id: number;
  regiment: Regiment;
  node: string;
  range: number;
  // Reachable or potentially reachable enemies from the spatial index, including distant ones.
  foes: readonly { id: number; node: string }[];
  goal?: string;
  engaged?: number;
  // Unit vector in the current charge direction, supplied only for an active charge.
  heading?: Point;
  stuck?: boolean;
  avoidLink?: string;
}
export interface StreetStep {
  link: string;
  from: StreetNode;
  to: StreetNode;
  length: number;
  speed: number;
  columns: number;
  width: number;
  stairs: boolean;
}
export type CityOrder =
  | { action: "shoot" | "melee"; target: number; speed: number }
  | { action: "move"; target?: number; step: StreetStep; keepCharge: boolean }
  | { action: "wait" | "search" };

// The caller retains distance along the step. Replan at the next junction, never snap floors.
export function advanceStreet(s: StreetStep, distance: number, travel: number, fighting = false) {
  const speed = s.stairs && fighting ? .6 : s.speed;
  const next = Math.min(s.length,Math.max(0,distance + Math.max(0,travel)*speed));
  const t = next / s.length;
  const lerp = (a:number,b:number) => a+(b-a)*t;
  return {distance:next,arrived:next === s.length,x:lerp(s.from.x,s.to.x),
    y:lerp(s.from.y,s.to.y),z:lerp(s.from.z,s.to.z)};
}

const length3 = (a: StreetPoint,b: StreetPoint) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const compare = (a:string,b:string) => a < b ? -1 : a > b ? 1 : 0;

export class SiegeCity {
  private readonly nodes = new Map<string,StreetNode>();
  private readonly adjacent = new Map<string,StreetLink[]>();
  private readonly buildings: CityMap["buildings"];
  private readonly interval: ReturnType<typeof createTerrainNavigation>["segmentInterval"];
  private readonly arrow: ReturnType<typeof createArrowTrajectory>;

  constructor(rules: BattleRules, map: CityMap) {
    this.interval = createTerrainNavigation(rules).segmentInterval;
    this.arrow = createArrowTrajectory(rules);
    this.buildings = map.buildings.filter(b=>!b.decoration);
    for (const n of map.nodes) {
      if (!n.id || this.nodes.has(n.id) || ![n.x,n.y,n.z].every(Number.isFinite))
        throw new Error("Invalid city node");
      this.nodes.set(n.id,{...n});
      this.adjacent.set(n.id,[]);
    }
    const ids = new Set<string>();
    for (const l of map.links) {
      const a = this.node(l.from), b = this.node(l.to);
      if (!l.id || ids.has(l.id) || !(l.width>0) || !length3(a,b) ||
          (a.z !== b.z && !l.stairs) || (l.gate && l.breach)) throw new Error("Invalid street link");
      ids.add(l.id);
      this.adjacent.get(l.from)!.push({...l});
      this.adjacent.get(l.to)!.push({...l,from:l.to,to:l.from});
    }
    for (const list of this.adjacent.values()) list.sort((a,b)=>compare(a.id,b.id));
  }

  private node(id:string) {
    const n = this.nodes.get(id);
    if (!n) throw new Error("Unknown city node " + id);
    return n;
  }

  private clear(a: StreetPoint,b: StreetPoint,margin: number,arc: number) {
    return this.buildings.every(box=>{
      const span = this.interval(a,b,box,margin);
      return !span || span.every(t=>this.arrow.arrowHeight(a.z,b.z,arc,t)>box.roof);
    });
  }

  canShoot(a: StreetPoint,b: StreetPoint) {
    return this.clear(a,b,0,this.arrow.arrowArcHeight(a,b));
  }

  private steps(id:string,u:Walker,s:StreetState) {
    const a = this.node(id);
    const out: StreetStep[] = [];
    for (const l of this.adjacent.get(id)!) {
      const b = this.node(l.to);
      if (s.blocked.has(l.id) || (l.gate && !s.open) || (l.breach && !s.breaches.has(l.breach)) ||
          (b.section && s.collapsed.has(b.section)) || (a.section && s.collapsed.has(a.section))) continue;
      if (!u.defender && u.kind==="archer" && b.section && b.section !== a.section &&
          !s.controlled?.has(b.section)) continue;
      if (l.stairs && (u.kind === "engine" || u.kind === "cavalry" ||
        (u.defender && u.kind !== "archer" && b.z>a.z))) continue;
      const width = Math.min(l.width,s.free.get(l.id) ?? l.width);
      if (width<u.width || !this.clear(a,b,u.width/2,0)) continue;
      out.push({link:l.id,from:a,to:b,length:length3(a,b),stairs:!!l.stairs,
        width,columns:Math.floor(width/u.width),speed:!l.stairs ? 1 : b.z>a.z ? .75 : .85});
    }
    return out;
  }

  // One shortest-path tree per origin and movement profile, shared across candidate targets.
  private paths(origin:string,u:Walker,s:StreetState,avoid?:string) {
    const costs = new Map<string,number>([[origin,0]]);
    const first = new Map<string,StreetStep>();
    const pending = new Set([origin]);
    while (pending.size) {
      let id = pending.values().next().value!;
      for (const n of pending) if (costs.get(n)! < costs.get(id)!) id = n;
      pending.delete(id);
      for (const step of this.steps(id,u,s)) {
        if (id === origin && step.link === avoid) continue;
        const cost = costs.get(id)! + step.length/step.speed;
        if (cost >= (costs.get(step.to.id) ?? Infinity)) continue;
        costs.set(step.to.id,cost);
        first.set(step.to.id,first.get(id) ?? step);
        pending.add(step.to.id);
      }
    }
    return {costs,first};
  }

  plan(actors: readonly CityActor[], state: StreetState) {
    const orders = new Map<number,CityOrder>();
    const free = new Map(state.free);
    const trees = new Map<string,ReturnType<SiegeCity["paths"]>>();
    const group = new Map<Regiment,string>();
    const noTraffic = new Map<string,number>();
    const reserved = new Map<number,number>();
    const pursuits = new Map<number,number>();
    const sorted = [...actors].sort((a,b)=>Number(b.engaged!==undefined)-Number(a.engaged!==undefined)||a.id-b.id);
    for (const u of sorted) {
      if (!(u.width>0) || !Number.isFinite(u.width)) throw new Error("Invalid city unit width");
      const source = this.node(u.node);
      if (source.section && state.collapsed.has(source.section)) {
        orders.set(u.id,{action:"wait"});
        continue;
      }
      const neighbors = this.steps(u.node,u,state);
      const contacts = state.free.size ? this.steps(u.node,u,{...state,free:noTraffic}) : neighbors;
      const enemies = u.foes.map(f=>({...f,p:this.node(f.node)}))
        .filter(f=>!f.p.section || !state.collapsed.has(f.p.section))
        .sort((a,b)=>Number(b.id===u.engaged)-Number(a.id===u.engaged) ||
          (reserved.get(a.id)??0)-(reserved.get(b.id)??0) ||
          length3(a.p,source)-length3(b.p,source) || a.id-b.id);
      const bow = u.kind === "archer";
      const choose = ():CityOrder => {
        if (u.kind !== "engine") {
          for (const f of enemies) {
            if (length3(source,f.p)>u.range) continue;
            if (bow && this.canShoot(source,f.p)) return {action:"shoot",target:f.id,speed:0};
            const touching = contacts.find(n=>n.to.id===f.node);
            if (!bow && (source.id===f.node || touching))
              return {action:"melee",target:f.id,speed:touching?.stairs ? .6 : 1};
          }
        }
        const avoid = u.stuck ? u.avoidLink : undefined;
        const key = JSON.stringify([u.node,u.width,u.kind,u.defender,avoid]);
        let tree = trees.get(key);
        if (!tree) {
          tree = this.paths(u.node,u,state,avoid);
          trees.set(key,tree);
        }
        const room = (step:StreetStep) => (free.get(step.link) ?? Infinity)>=u.width;
        const sortedSteps = neighbors.filter(n=>room(n) && n.link!==avoid)
          .sort((a,b)=>Number(b.link===group.get(u.regiment))-Number(a.link===group.get(u.regiment)) ||
            a.length-b.length || compare(a.link,b.link));
        let target: number | undefined;
        let next: StreetStep | undefined;
        if (bow) {
          // Try a short sidestep before moving to a distant firing position.
          for (const step of sortedSteps) {
            const foe = enemies.find(f=>length3(step.to,f.p)<=u.range && this.canShoot(step.to,f.p));
            if (foe) { next=step; target=foe.id; break; }
          }
        }
        if (!next && u.goal) next = tree.first.get(u.goal);
        if (!next && u.goal !== u.node && u.kind !== "engine") {
          let best = Infinity;
          for (const foe of enemies) {
            if ((pursuits.get(foe.id)??0)>=2) continue;
            const cost = tree.costs.get(foe.node);
            if (cost === undefined || !tree.first.has(foe.node)) continue;
            const score = cost * (1+(reserved.get(foe.id)??0));
            if (score < best) {best=score; next=tree.first.get(foe.node); target=foe.id;}
          }
        }
        if (next && !room(next)) {
          const dest = target === undefined ? u.goal : enemies.find(e=>e.id===target)?.node;
          if (dest) next = this.paths(u.node,u,{...state,free},avoid).first.get(dest);
          if (!next) return {action:"wait"};
        }
        if (!next && u.stuck) next=sortedSteps[0];
        if (!next) return {action:u.goal===u.node ? "wait" : "search"};
        const width = Math.min(next.width,free.get(next.link) ?? Infinity);
        free.set(next.link,width-u.width);
        if (!state.loosenRanks) group.set(u.regiment,next.link);
        if (target !== undefined) pursuits.set(target,(pursuits.get(target)??0)+1);
        const dx=next.to.x-source.x, dy=next.to.y-source.y;
        const keepCharge = u.kind==="cavalry" && !!u.heading &&
          (dx*u.heading.x+dy*u.heading.y) >= Math.cos(Math.PI/6)*Math.hypot(dx,dy);
        return {action:"move",target,step:{...next,columns:Math.floor(width/u.width)},keepCharge};
      };
      const order = choose();
      orders.set(u.id,order);
      if ("target" in order && order.target !== undefined)
        reserved.set(order.target,(reserved.get(order.target)??0)+1);
    }
    return orders;
  }
}
