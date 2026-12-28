import { soldierTickRate } from "./ai-config";
import type { Regiment } from "./siege-config";

const priority = { cavalry:0, shield:1, sword:2, pike:3, archer:4 };
export interface Passage {
  id: string;
  gate: boolean;
  // Physical width and free width at the entrance in the same units as body width.
  width: number;
  freeWidth: number;
  // Beginning of the contiguous free strip measured from the left edge.
  freeStart?: number;
  blocked?: boolean;
  predictedBreak?: number;
  defenseTicks: number;
  queueTicks: number;
}
export interface Approach {
  passage: string;
  travelTicks: number;
  // The core checks run-up distance, heading, valid target and collision clearance.
  chargeReady?: boolean;
  safe?: boolean;
}
export interface Entrant {
  id: number;
  regiment: Regiment;
  role: keyof typeof priority;
  width: number;
  routes: readonly Approach[];
  inside?: string;
  exited?: string;
  engaged?: boolean;
  shooting?: boolean;
  climbing?: boolean;
  waitSince: number;
}
export interface PassageOrder {
  action: "fight" | "shoot" | "finishClimb" | "stage" | "approach" | "wait" |
    "enter" | "continue" | "spread" | "retask";
  passage?: string;
  charge?: boolean;
  columns?: number;
  offset?: number;
  side?: -1 | 1;
}

// Local offsets. Recompute using the available plaza width after clearing the passage.
export function formationOffsets(ids: readonly number[], width: number, pitch: number, cavalry: boolean) {
  if (!Number.isFinite(pitch) || pitch <= 0 || !Number.isFinite(width) || width < pitch)
    throw new RangeError("Formation does not fit");
  const columns = Math.floor(width/pitch);
  const slots = new Map<number,{ lateral:number; depth:number }>();
  let index = 0;
  for (let rank=0;index<ids.length;rank++) {
    const count = Math.min(ids.length-index,columns,cavalry ? 1+rank*2 : columns);
    for (let i=0;i<count;i++)
      slots.set(ids[index++],{lateral:(i-(count-1)/2)*pitch,depth:-rank*pitch});
  }
  return slots;
}

export class PassageRouter {
  private previous = new Map<number,string>();
  private sides = new Map<number,-1|1>();

  plan(tick: number, open: boolean, breaches: ReadonlySet<string>,
    passages: readonly Passage[], soldiers: readonly Entrant[]) {
    const lanes = new Map(passages.map(p => [p.id,{
      ...p,cursor:p.freeStart ?? 0,free:Math.max(0,Math.min(p.freeWidth,p.width-(p.freeStart ?? 0))),assigned:0,
      legal:!p.blocked && (p.gate ? open : breaches.has(p.id))
    }]));
    if (lanes.size !== passages.length || passages.some(p => (p.freeStart ?? 0) < 0))
      throw new Error("Invalid passage");
    if (new Set(soldiers.map(u=>u.id)).size !== soldiers.length) throw new Error("Duplicate entrant");
    const group = new Map<Regiment,string>();
    const next = new Map<number,string>();
    const sides = new Map<number,-1|1>();
    const orders = new Map<number,PassageOrder>();
    const spread = new Map<string,number>();
    const ranked = [...soldiers].sort((a,b) => priority[a.role]-priority[b.role] ||
      a.waitSince-b.waitSince || a.id-b.id);
    for (const u of ranked) {
      if (!Number.isFinite(u.width) || u.width <= 0) throw new RangeError("Invalid body width");
      const choose = (): PassageOrder => {
        if (u.climbing) return {action:"finishClimb"};
        if (u.engaged) return {action:"fight"};
        if (u.inside !== undefined) return {action:"continue",passage:u.inside};
        if (u.exited !== undefined) {
          const balance = spread.get(u.exited) ?? 0;
          const side = this.sides.get(u.id) ?? (balance > 0 ? -1 : 1);
          sides.set(u.id,side);
          spread.set(u.exited,balance+side);
          return {action:"spread",passage:u.exited,side};
        }
        if (u.role === "archer" && u.shooting) return {action:"shoot"};
        const cavalry = u.role === "cavalry";
        const routes = u.routes.flatMap(r => {
          const p = lanes.get(r.passage);
          if (!p || p.width < u.width || p.blocked || (u.role === "archer" && !r.safe)) return [];
          const charge = cavalry && !!r.chargeReady;
          const groupCost = group.has(u.regiment) && group.get(u.regiment)!==p.id ? soldierTickRate : 0;
          const change = this.previous.has(u.id) && this.previous.get(u.id)!==p.id ? soldierTickRate/2 : 0;
          const congestion = (p.assigned / p.width + Number(p.free<u.width))*soldierTickRate;
          const cost = r.travelTicks + p.queueTicks + p.defenseTicks + groupCost + change +
            congestion - (charge ? soldierTickRate : 0);
          return [{p,r,cost,charge}];
        });
        const legal = routes.filter(o=>o.p.legal).sort((a,b) => a.cost-b.cost ||
          (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0));
        let best = legal[0];
        // At a full entrance another reachable strip may be free right now.
        // Never move an actor across the map to fill an unused slot.
        if (best && best.r.travelTicks===0 && best.p.free<u.width)
          best = legal.find(o=>o.r.travelTicks===0 && o.p.free>=u.width) ?? best;
        if (!best) {
          const soon = routes.filter(o=>o.p.predictedBreak !== undefined)
            .sort((a,b)=>Math.max(tick+a.cost,a.p.predictedBreak!) - Math.max(tick+b.cost,b.p.predictedBreak!) ||
              (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0))[0];
          if (soon) return {action:"stage",passage:soon.p.id};
          return {action:cavalry ? "wait" : "retask"};
        }
        const {p,r,charge} = best;
        if (!group.has(u.regiment)) group.set(u.regiment,p.id);
        next.set(u.id,p.id);
        p.assigned += u.width;
        const base = {passage:p.id,columns:Math.floor(p.width/u.width)};
        if (r.travelTicks>0) return {...base,action:"approach"};
        if (p.free<u.width) return {...base,action:"wait"};
        const offset = p.cursor+u.width/2;
        p.cursor += u.width;
        p.free -= u.width;
        return {...base,action:"enter",charge,offset};
      };
      orders.set(u.id,choose());
    }
    this.previous = next;
    this.sides = sides;
    return orders;
  }
}
