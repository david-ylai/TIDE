import type { Point } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { DecisionSchedule } from "./decision-schedule";
import type { SquadPosition } from "./squad-tactics";

const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
const dot = (a: Point, b: Point) => a.x*b.x+a.y*b.y;
const minus = (a: Point, b: Point) => ({ x:a.x-b.x,y:a.y-b.y });
const unitVector = (p: Point): Point => {
  const d = Math.hypot(p.x,p.y) || 1;
  return {x:p.x/d,y:p.y/d};
};
const right = (p: Point) => ({x:p.y,y:-p.x});
const add = (p: Point, v: Point, d: number) => ({x:p.x+v.x*d,y:p.y+v.y*d});

class MarchPath {
  readonly ends = [0];
  readonly axes: Point[] = [];
  constructor(readonly points: readonly Point[]) {
    for (let i=1;i<points.length;i++) {
      this.ends.push(this.ends[i-1]+distance(points[i-1],points[i]));
      this.axes.push(unitVector(minus(points[i],points[i-1])));
    }
  }
  get length() { return this.ends.at(-1)!; }

  // Offset lanes meet on the angle bisector. The planner reserves the turn
  // envelope, while rear ranks reach the same corner after the front rank.
  private lateral(i: number, offset: number): Point {
    const prev = right(this.axes[Math.max(0,i-1)]), next = right(this.axes[Math.min(i,this.axes.length-1)]);
    const bisector = unitVector(add(prev,next,1));
    return add(this.points[i],bisector,offset/Math.max(.72,dot(next,bisector)));
  }
  slot(s: number, offset: number): Point {
    if (s<=0) return add(this.lateral(0,offset),this.axes[0],s);
    if (s>=this.length) return this.lateral(this.points.length-1,offset);
    let i=0;
    while(this.ends[i+1]<s) i++;
    const a=this.lateral(i,offset), b=this.lateral(i+1,offset);
    return add(a,minus(b,a),(s-this.ends[i])/(this.ends[i+1]-this.ends[i]));
  }
  measure(p: Point, near: number, leash: number, lateral: number): number {
    let best=Infinity, at=near;
    for(let i=0;i<this.axes.length;i++) {
      const length=this.ends[i+1]-this.ends[i];
      if(this.ends[i+1]<near-leash || this.ends[i]>near+leash) continue;
      const a=this.lateral(i,lateral), b=this.lateral(i+1,lateral), axis=minus(b,a);
      const f=Math.max(i===0 ? -leash/length : 0,Math.min(1,dot(minus(p,a),axis)/(dot(axis,axis)||1)));
      const gap=distance(p,add(a,axis,f));
      if(gap<best) { best=gap; at=this.ends[i]+f*length; }
    }
    return at;
  }
}

interface March {
  readonly enemy: number;
  readonly destination: Point;
  readonly revision: number;
  readonly path: MarchPath;
  readonly scale: number;
  readonly slots: ReadonlyMap<number,Point>;
  readonly actual: Map<number,number>;
  progress: number;
}

const CENTER = {x:0,y:0};
const centerOf = (group:SquadPosition) =>
  group.living.reduce((p,u)=>add(p,u,1/group.living.length),CENTER);

function formationSpace(group:SquadPosition, terrain:BattleTerrain) {
  const radius=Math.max(...group.living.map(u=>u.stats.radius));
  const span=Math.max(radius,...group.living.map(u=>Math.abs(u.slotX)));
  const capacity=Math.min(...terrain.highland!.ramps.map(r=>r.width/2-2));
  const scale=Math.min(1,Math.max(0,(capacity-radius)/(span*1.4)));
  const clearance=Math.ceil(Math.min(capacity,radius+span*scale*1.4));
  const center=centerOf(group);
  return {span,scale,clearance,origin:terrain.isFree(center,clearance)?center:group};
}

export interface FiringMarch {
  readonly points: readonly Point[];
  readonly clearance: number;
  readonly revision: number;
  readonly distance: number;
}

/** One ordered ground route per V4 formation, not one route or waypoint choice per soldier. */
export class TerrainMarch {
  private readonly marches = new Map<number,March>();
  private readonly retries = new Map<number,{ enemy:number; revision:number; at:number }>();

  preview(group:SquadPosition, destination:Point, terrain:BattleTerrain, probe:number,
    decisions?:DecisionSchedule): FiringMarch | undefined {
    const {origin,clearance}=formationSpace(group,terrain);
    if(!terrain.isFree(origin,clearance) || !terrain.canMove(destination,destination,clearance))return undefined;
    const found=terrain.canMove(origin,destination,clearance)?[origin,destination]:
      terrain.navigation.route(`firing:${group.squad.id}:${probe}`,origin,destination,clearance,decisions,undefined,true);
    let first=found.length-1;
    while(first>=0&&!terrain.canMove(origin,found[first],clearance))first--;
    if(first<0)return undefined;
    const points=[origin,...found.slice(first)];
    if(distance(points.at(-1)!,destination)>.01 ||
      points.some((p,i)=>i>0&&!terrain.canMove(points[i-1],p,clearance))) return undefined;
    const length=points.reduce((n,p,i)=>i?n+distance(points[i-1],p):0,0);
    return {points:points.map(p=>({x:p.x,y:p.y})),clearance,revision:terrain.navigation.revision,distance:length};
  }

  goals(group: SquadPosition, enemy: number, destination: Point, terrain: BattleTerrain, dt: number, time: number,
    decisions?: DecisionSchedule, pause = false, firing?:{route:FiringMarch; shooting:ReadonlySet<number>}): ReadonlyMap<number,Point> {
    const {squad,living}=group, radius=Math.max(...living.map(u=>u.stats.radius));
    let march=this.marches.get(squad.id);
    if(!march || march.enemy!==enemy || march.revision!==terrain.navigation.revision ||
        distance(march.destination,destination)>(firing?.route ? .01 : radius*10)) {
      this.marches.delete(squad.id);
      const retry=this.retries.get(squad.id);
      if(!firing && retry?.enemy===enemy && retry.revision===terrain.navigation.revision && time<retry.at) return new Map();
      this.retries.set(squad.id,{enemy,revision:terrain.navigation.revision,at:time+.75});
      const {span,scale,clearance,origin}=formationSpace(group,terrain);
      const points=firing?.route.points ??
        terrain.navigation.route(`terrain-march:${squad.id}`,origin,destination,clearance,decisions,enemy);
      const path=new MarchPath(points.filter((p,i)=>!i || distance(p,points[i-1])>.01));
      if(!path.axes.length) return new Map();
      const axis=path.axes[0], side=right(axis);
      const slots=new Map(living.map(u=>{
        const offset=minus(u,firing?.route.points[0]??origin);
        return [u.id,{x:Math.max(-span,Math.min(span,dot(offset,side))),y:-dot(offset,axis)}];
      }));
      march={enemy,destination:{...destination},revision:terrain.navigation.revision,path,scale,slots,
        actual:new Map([...slots].map(([id,slot])=>[id,-slot.y])),progress:0};
      this.marches.set(squad.id,march);
    }
    const {path,slots,scale}=march;
    const leash=radius*10;
    const front=path.slot(march.progress,0);
    const projected=[];
    for(const u of living) {
      const offset=slots.get(u.id)??{x:0,y:0};
      const s=path.measure(u,march.actual.get(u.id)??0,leash,offset.x*scale);
      march.actual.set(u.id,s);
      if(u.attackAt<0&&!firing?.shooting.has(u.id)) projected.push(s+offset.y);
    }
    projected.sort((a,b)=>a-b);
    const actual=projected[Math.floor(projected.length*.65)]??march.progress;
    const speed=Math.min(...living.map(u=>u.stats.speed));
    const pace=speed*terrain.sample(front.x,front.y).speed*dt;
    if(!pause) march.progress=Math.min(path.length+leash, march.progress+
      Math.max(0,Math.min(pace,actual+radius*2-march.progress)));
    return new Map(living.map(u=>{
      const offset=slots.get(u.id)??{x:0,y:0};
      // Row order is geometric. Limited forward look-ahead cannot skip a turn.
      const ideal=march.progress-offset.y;
      const onPath=march.actual.get(u.id)!;
      const next=Math.max(onPath,Math.min(ideal,onPath+radius*2));
      const goal=path.slot(next,offset.x*scale);
      if(terrain.canMove(u,goal,u.stats.radius)) return [u.id,goal];
      const corner=path.ends.find(end=>end>=onPath-1 && end<next);
      const short=path.slot(corner??onPath,offset.x*scale);
      if(terrain.canMove(u,short,u.stats.radius)) return [u.id,short];
      const safe=path.slot(Math.min(next,onPath+radius/2),0);
      if(terrain.canMove(u,safe,u.stats.radius)) return [u.id,safe];
      return [u.id,path.slot(onPath-radius,0)];
    }));
  }
}
