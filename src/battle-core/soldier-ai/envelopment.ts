import type { Point,Soldier } from "../domain";
import type { LineOrder } from "../contact-line";
import type { RegimentCommand } from "../regiment-formation";
import type { SpatialIndex } from "../spatial-index";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import { frontageDistance as distance, projection as dot } from "../frontage-windows";
import { pressureLegClear } from "../frontage-pressure";
import type { FrontRank } from "./front-rank";
import { reservationTicks, soldierTickRate } from "./ai-config";
import { across,depthLimit,dispatchLimit,laneFits,minWidth,openings,overlap,
  pointAt,roleOf,sector,wingScore,type Lane,type Opening } from "./opening-geometry";

type Kind="gap"|"flank";
type Phase="approach"|"inside"|"exit"|"cancel"|"withdraw"|"engage";
type Path=Lane & {kind:Kind; target:Soldier; axis:Point; wing:number; score:number;
  front:number; crossing:boolean; best:number; until:number; key?:string};
export interface ManeuverRecord extends Lane {
  id:number; target:number; kind:Kind; phase:Phase; tick:number; wing:number; sector:number;
}
interface Frame {
  group:SquadPosition; axis:Point; foes:Soldier[]; gaps:Opening[]; urgent:boolean;
  front:number; width:number; contact:number;
}
const keyOf=(g:Opening)=>g.a.id+"/"+g.b.id;
const point=(p:Point)=>({x:p.x,y:p.y});
const priority={gallop:0,sword:1,mounted:2,shield:3,pike:4};

/** Per-side, per-battle short movements for unassigned troops. Existing
 * attacks, active charges, bridge queues and the front's own reserves win. */
export class Envelopment {
  private paths=new Map<number,Path>();
  private observations=new Map<number,{tick:number;enemies:Soldier[];ages:Map<string,number>}>();
  private records:ManeuverRecord[]=[];
  reset() { this.paths.clear();this.observations.clear();this.records=[]; }
  inspect() { return this.records.map(r=>({...r,entry:point(r.entry),exit:point(r.exit)})); }

  update(groups:readonly SquadPosition[], commands:ReadonlyMap<string,RegimentCommand>,
    axes:ReadonlyMap<number,Point>, ready:ReadonlySet<number>, orders:Map<number,LineOrder>,
    ranks:FrontRank, terrain:BattleTerrain,index:SpatialIndex,tick:number,soft:number,
    opposition:readonly SquadPosition[]=[]) {
    this.records=[];
    const next=new Map<number,Path>();
    const lanes:Lane[]=[];
    const taken=new Set<number>();
    const live=new Map<number,Soldier>();
    // Keep the existing pursuit owner. A small pinned remainder does not
    // warrant a second ring of troops from neighbouring formations.
    const remnants=new Set(opposition.filter(g=>g.living.length<=2).map(g=>g.squad.id));
    const engagedRemnants=new Set<number>();
    const jobs:{u:Soldier;frame:Frame;limit:number}[]=[];
    const remember=(u:Soldier,p:Path,phase:Phase)=>{
      this.records.push({id:u.id,kind:p.kind,tick,phase,target:p.target.id,wing:p.wing,
        entry:p.entry,exit:p.exit,radius:p.radius,sector:sector(p.exit,p.target,p.axis)});
    };
    for(const g of groups) for(const u of g.living) {
      live.set(u.id,u);
      if(ready.has(u.id) && remnants.size) {
        for(const v of index.nearby(u.x,u.y,terrain.attackRange(u),u.team===0?1:0))
          if(v.hp>0 && remnants.has(v.squad) && distance(v,u)<=terrain.attackRange(u)+v.stats.radius &&
              terrain.canAttack(u,v,false)) engagedRemnants.add(v.squad);
      }
      const o=orders.get(u.id);
      if(o?.reservation) lanes.push({entry:o.point,exit:o.reservation,radius:u.stats.radius});
      if(o?.role==="fill" || o?.guard!==undefined || ranks.reserved(u.id) || ranks.protected(u.id))
        taken.add(u.id);
    }

    for(const group of groups) {
      const id=group.squad.id, living=group.living;
      const command=group.squad.regimentId ? commands.get(group.squad.regimentId) : undefined;
      if(!living.length || command?.standby || command?.joiningZone || command?.flankManeuver?.phase==="march") continue;
      const lead=living[0],size=lead.stats.radius*2;
      const center={x:0,y:0};
      for(const v of living) {center.x+=v.x/living.length;center.y+=v.y/living.length;}
      const foes=index.nearby(center.x,center.y,size*8,lead.team===0?1:0)
        .filter(v=>v.hp>0 && distance(center,v)<=size*8 && terrain.canAttack(center,v,false));
      if(!foes.length) continue;
      const near=foes.reduce((a,b)=>distance(center,a)<distance(center,b)?a:b);
      const d=distance(center,near)||1;
      const axis=axes.get(id)??{x:(near.x-center.x)/d,y:(near.y-center.y)/d};
      const previous=this.observations.get(id);
      const gaps=openings(foes,axis,size), ages=new Map<string,number>();
      const urgent=!!previous?.enemies.some(v=>v.hp<=0) ||
        foes.some(v=>!!v.followThrough || v.chargeArmed) ||
        !!previous && previous.enemies.length>=foes.length+2;
      for(const gap of gaps) {
        const key=keyOf(gap);
        ages.set(key,previous?.tick===tick-1 ? previous.ages.get(key)??tick : tick);
      }
      this.observations.set(id,{tick,enemies:foes,ages});
      if(!axes.has(id)) continue; // Observe on approach, never reroute a marching formation.
      const row=living.filter(v=>orders.get(v.id)?.row===1);
      const engaged=living.filter(v=>ready.has(v.id)).length;
      const contact=Math.min(1,engaged/Math.max(row.length,1));
      const candidates=living.filter(u=>{
        const o=orders.get(u.id);
        return !taken.has(u.id) && !ready.has(u.id) && !u.hero && !u.garrison && !u.preparingPike &&
          !u.brace && !u.followThrough && !u.recharge && u.attackAt<0 && u.kind!=="archer" &&
          (u.kind!=="cavalry" || u.chargeSpent) && (u.control?.untilTick??0)<=tick &&
          (u.castUntil??0)*soldierTickRate<=tick && !command?.pursuit?.has(u.id) && !command?.chaseReserve?.has(u.id) &&
          !!o && !o.reservation && o.row!==1 && !o.reengaging && o.role!=="pike" &&
          (o.reason || o.role==="reserve" || this.paths.has(u.id));
      });
      if(!candidates.length) continue;
      const ratio=living.length/foes.length;
      const limit=dispatchLimit(candidates.length,ratio,contact);
      const frame={group,axis,foes,gaps,urgent,front:Math.min(...foes.map(v=>dot(v,axis))),
        width:size,contact};
      for(const u of candidates) if(limit || this.paths.has(u.id)) jobs.push({u,frame,limit});
    }
    for(const [id,o] of this.observations) if(o.tick!==tick) this.observations.delete(id);
    const rank=(u:Soldier)=>this.paths.get(u.id)?.crossing ? -2 : this.paths.has(u.id) ? -1 : priority[roleOf(u)];
    jobs.sort((a,b)=>rank(a.u)-rank(b.u)||a.u.id-b.u.id);
    const counts=new Map<number,number>();
    for(const {u,frame,limit} of jobs) {
      const id=u.squad, prior=this.paths.get(u.id), f=frame.axis;
      const size=u.stats.radius*2, side=across(f), x=dot(u,side), y=dot(u,f);
      const used=counts.get(id)??0;
      if(used>=limit && !prior?.crossing) continue;
      const supported=frame.group.living.some(v=>v!==u && distance(v,u)<=size*3 && !v.garrison);
      const depth=depthLimit(u,supported);
      const clear=(a:Point,b:Point)=>terrain.isFree(b,u.stats.radius) &&
        pressureLegClear(u,a,b,terrain,index,soft,a===u);
      const safe=(p:Path)=>{
        const start=p.crossing?u:p.entry;
        if(dot(p.exit,f)>frame.front+depth+.001 || !clear(u,start) || !clear(start,p.exit)) return false;
        return !lanes.some(l=>overlap(l,{entry:u,exit:start,radius:p.radius}) ||
          overlap(l,{entry:start,exit:p.exit,radius:p.radius}));
      };
      const validGap=(g:Opening,lateral:number,a:Point,b:Point)=>
        laneFits(u,g,lateral,a,b,u.stats.speed*Math.min(terrain.sample(u.x,u.y).speed,
          terrain.sample(a.x,a.y).speed,terrain.sample(b.x,b.y).speed));
      let path:Path|undefined;
      if(prior) {
        if(distance(u,prior.entry)<=u.stats.radius*.5 || dot(u,prior.axis)>=dot(prior.entry,prior.axis) &&
            Math.abs(dot(u,across(prior.axis))-dot(prior.entry,across(prior.axis)))<u.stats.radius*.5)
          prior.crossing=true;
        if(prior.crossing && distance(u,prior.exit)<=u.stats.radius*.5) {
          remember(u,prior,"exit");
          continue;
        }
        const gap=frame.gaps.find(g=>keyOf(g)===prior.key);
        const ok=prior.target.hp>0 && frame.foes.includes(prior.target) && dot(f,prior.axis)>.9 &&
          (prior.kind==="flank" || gap && validGap(gap,dot(prior.exit,side),prior.crossing?u:prior.entry,prior.exit));
        const remaining=distance(u,prior.crossing?prior.exit:prior.entry)+(prior.crossing?0:distance(prior.entry,prior.exit));
        if(remaining<prior.best-u.stats.radius*.2 && u.moving) {
          prior.best=remaining;
          prior.until=tick+reservationTicks[prior.kind];
        }
        if(ok && prior.until>tick && safe(prior)) path=prior;
        else {
          // A closed entry is never forced. After crossing the face, let
          // normal legal targeting fight the new screen on this same step.
          const withdraw=prior.kind==="gap" && prior.crossing && y<prior.front && distance(u,prior.entry)>u.stats.radius*.5 && clear(u,prior.entry) &&
            !lanes.some(l=>overlap(l,{entry:u,exit:prior.entry,radius:u.stats.radius}));
          if(withdraw) {
            orders.set(u.id,{lineSquad:id,row:2,stage:"engage",role:"outer",maneuver:"gap",
              pressure:true,point:prior.entry,reservation:prior.entry});
            lanes.push({entry:u,exit:prior.entry,radius:u.stats.radius});
          }
          remember(u,prior,withdraw?"withdraw":prior.crossing && y>=prior.front?"engage":"cancel");
          continue;
        }
      }
      if(!path) {
        if(!frame.urgent && (tick+id)%2) continue;
        if(frame.foes.every(v=>engagedRemnants.has(v.squad))) continue;
        const options:Path[]=[];
        const offer=(entry:Point,exit:Point,wing:number,score:number,key?:string)=>{
          if(distance(u,entry)>size*5 || dot(exit,f)<=y || dot(entry,f)<y-size*.25) return;
          const kind=wing?"flank":"gap";
          const role=roleOf(u);
          // A preference among nearby objectives. Attack legality and damage
          // still belong to normal targeting and combat.
          const cost=(v:Soldier)=>distance(exit,v)-size*Number(
            role==="mounted" && v.kind==="archer" || role==="pike" && v.kind==="cavalry" ||
            role==="sword" && sector(exit,v,f)>=2);
          const target=frame.foes.reduce((a,b)=>cost(a)<=cost(b)?a:b);
          if(engagedRemnants.has(target.squad)) return;
          const p:Path={kind,entry,exit,target,wing,score,key,axis:f,front:frame.front,
            radius:wing?u.stats.radius:minWidth(u)/2,crossing:distance(u,entry)<u.stats.radius*.5,
            best:distance(u,entry)+distance(entry,exit),until:tick+reservationTicks[kind]};
          if(safe(p)) options.push(p);
        };
        if(frame.contact>=.5 && y<frame.front) for(const g of frame.gaps) {
          const key=keyOf(g), age=tick-this.observations.get(id)!.ages.get(key)!;
          const delayed=(g.a.control?.untilTick??0)>tick || (g.b.control?.untilTick??0)>tick;
          if(!frame.urgent && age<(delayed?4:3)) continue;
          const span=g.right-g.left,w=minWidth(u);
          const capacity=Math.floor(span/w);
          for(let i=0;i<capacity;i++) {
            const lateral=g.left+span*(i+.5)/capacity;
            const entry=pointAt(f,lateral,Math.max(y,g.front-size*1.2));
            const role=roleOf(u);
            const advance=role==="shield" ? size*.25 : role==="pike" ? size*.5 : size*1.35;
            const exit=pointAt(f,lateral,Math.min(g.back+advance,frame.front+depth));
            if(validGap(g,lateral,entry,exit)) offer(entry,exit,0,1.2-distance(u,entry)/(size*10),key);
          }
        }
        if(frame.urgent || (tick+id)%6===0) {
          const face=frame.foes.filter(v=>dot(v,f)<=frame.front+frame.width*2);
          for(const sign of [-1,1]) {
            const edge=Math.max(...face.map(v=>sign*dot(v,side)+v.stats.radius));
            const role=roleOf(u), offset=role==="mounted"?1.65:role==="sword"?1.05:.7;
            const lateral=sign*(edge+offset*size);
            const entry=pointAt(f,lateral,Math.max(y,frame.front-size*1.3));
            const exit=pointAt(f,lateral,frame.front+Math.min(depth,size*(frame.contact<.5 ? .25 : offset*1.5)));
            const nearby=index.nearby(entry.x,entry.y,size*3,u.team).filter(v=>v!==u && v.hp>0);
            const traffic=nearby.length+lanes.filter(l=>distance(l.exit,entry)<size*3).length;
            const riders=nearby.filter(v=>v.kind==="cavalry").length;
            const threat=frame.foes.filter(v=>distance(v,exit)<terrain.attackRange(v)+size).length;
            const space=Math.min(...face.map(v=>distance(exit,v)-v.stats.radius))/size;
            const score=wingScore(Math.abs(lateral-x)/(size*5),space,traffic/4,threat/3,riders/2);
            const angle=sector(exit,nearTarget(face,exit),f);
            if((role==="shield" || role==="pike") && angle>2) continue;
            offer(entry,exit,sign,score);
          }
        }
        path=options.sort((a,b)=>b.score-a.score||distance(u,a.entry)-distance(u,b.entry)||a.wing-b.wing)[0];
      }
      if(!path) continue;
      const goal=path.crossing?path.exit:path.entry;
      lanes.push({entry:u,exit:goal,radius:path.radius});
      if(!path.crossing) lanes.push(path);
      next.set(u.id,path);
      counts.set(id,used+1);
      orders.set(u.id,{lineSquad:id,row:2,role:"outer",stage:"engage",point:goal,
        pressure:true,maneuver:path.kind,wing:path.wing,approachTarget:path.target.id,reservation:path.exit});
      remember(u,path,path.crossing?"inside":"approach");
    }
    // Tasks can also end before route evaluation (death, defense, a fill
    // order or a new formation command). Do not silently count them as exits.
    const seen=new Set(this.records.map(r=>r.id));
    for(const [id,p] of this.paths) if(!seen.has(id)) {
      const u=live.get(id);
      if(u) remember(u,p,ready.has(id)?"engage":"cancel");
    }
    this.paths=next;
  }
}
function nearTarget(foes:Soldier[],point:Point) {
  return foes.reduce((a,b)=>distance(point,a)<=distance(point,b)?a:b);
}
