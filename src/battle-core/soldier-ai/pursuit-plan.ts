import type { SquadPosition } from "../squad-tactics";
import type { RegimentCommand } from "../regiment-formation";
import type { Soldier } from "../domain";

type Assignment={owner:number; distance:number; since:number};
type Front=SquadPosition;
const id=(p:Front)=>p.squad.id;

// Own movement only. Do not change a soldier's combat lock, attack or charge.
export class PursuitPlan {
  private readonly owners=new Map<number,Assignment>();

  update(friends:Front[],enemies:Front[],cmd:(p:Front)=>RegimentCommand,
    route:(p:Front,e:Front)=>number,speed:(p:Front)=>number,
    contact:(u:Soldier,v:Soldier)=>boolean,available:(p:Front)=>boolean,
    time:number,timeout:number,progress:number,spread:number){
    const small=enemies.filter(e=>e.living.length<=3);
    const fronts=enemies.filter(e=>e.living.length>3);
    const free=friends.filter(p=>{
      if(!available(p))return false;
      const active=fronts.find(e=>id(e)===cmd(p).targetSquad);
      return !active || !p.living.some(u=>active.living.some(v=>
        u.attackAt>=0 && u.attackTarget===v.id || contact(u,v)));
    });
    const taken=new Set<number>(),covered=new Set<number>(),leaders=new Map<number,Front>();
    const costs=new Map<Front,Map<Front,number>>();
    const distance=(p:Front,e:Front)=>{
      let row=costs.get(p);
      if(!row){row=new Map();costs.set(p,row);}
      if(!row.has(e))row.set(e,route(p,e));
      return row.get(e)!;
    };
    // Match existing fights first. A single formation cannot be the sole
    // pursuer of two different remnants. Prefer infantry over an unused
    // charge when both can arrive within the same short window.
    const choices=small.flatMap(e=>free.flatMap(p=>{
      const engaged=p.living.some(u=>e.living.some(v=>contact(u,v)));
      const d=engaged?0:distance(p,e);
      if(!Number.isFinite(d))return [];
      const old=this.owners.get(id(e));
      const prior=old?.owner===id(p);
      const stalled=prior && !engaged && d>=old.distance-progress && time-old.since>=timeout;
      const eta=d/speed(p)+(fronts.length && p.squad.kind==="cavalry" ? .75 : 0);
      return [{e,p,d,engaged,prior,stalled,eta}];
    }));
    choices.sort((a,b)=>Number(b.engaged)-Number(a.engaged)||Number(a.stalled)-Number(b.stalled)||
      Number(b.prior)-Number(a.prior)||a.eta-b.eta||id(a.e)-id(b.e)||id(a.p)-id(b.p));
    const assign=(p:Front,e:Front)=>{
      cmd(p).chaseOwner=id(e);
      taken.add(id(p));
    };
    for(const {e,p,d,stalled} of choices){
      if(leaders.has(id(e)) || taken.has(id(p)))continue;
      leaders.set(id(e),p);
      assign(p,e);
      const old=this.owners.get(id(e));
      if(!old || old.owner!==id(p) || d<old.distance-progress)
        this.owners.set(id(e),{owner:id(p),distance:d,since:time});
      if(!stalled)covered.add(id(e));
    }
    for(const e of small)if(!leaders.has(id(e)))
      this.owners.delete(id(e));
    // A separated group or an outnumbered pursuer may need one backup.
    for(const e of small){
      const lead=leaders.get(id(e));
      if(!lead || e.living.length<2 || (lead.living.length>=e.living.length &&
          Math.hypot(e.right-e.left,e.bottom-e.top)<=spread))continue;
      const backup=choices.find(c=>c.e===e && !c.stalled && !taken.has(id(c.p)));
      if(backup)assign(backup.p,e);
    }
    const load=new Map<number,number>();
    for(const p of free){
      const c=cmd(p);
      if(taken.has(id(p)))continue;
      if(!fronts.length){
        // No new standby orders if any survivor lacks a progressing owner.
        if(covered.size===small.length && !p.living.some(u=>u.attackAt>=0))c.standby=true;
        continue;
      }
      const prior=fronts.find(e=>id(e)===(c.reliefTarget??c.armyTarget??c.targetSquad));
      if(prior && Number.isFinite(distance(p,prior))){
        c.reliefTarget=id(prior);
        load.set(id(prior),(load.get(id(prior))??0)+p.living.length);
        continue;
      }
      const options=fronts.map(e=>({e,cost:distance(p,e)/speed(p)+
        (load.get(id(e))??0)/e.living.length})).filter(o=>Number.isFinite(o.cost));
      options.sort((a,b)=>a.cost-b.cost||id(a.e)-id(b.e));
      const best=options[0]?.e;
      if(!best)continue;
      c.reliefTarget=id(best);
      load.set(id(best),(load.get(id(best))??0)+p.living.length);
    }
  }
}
