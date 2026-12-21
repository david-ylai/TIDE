import type { Point, Soldier } from "../domain";
import type { RegimentCommand } from "../regiment-formation";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";

type Order = { target:number; until:number; sector:number; score:number; job:string };
type Front = { id:string; units:Soldier[]; cmd:RegimentCommand; p:SquadPosition; pinned:boolean };
type Assessment = { strength:number; count:number; dps:number; health:number };
type Detail = { target:number; until:number; members:number[] };

const gap=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function crossing(a:Point,b:Point,c:Point,d:Point){
  const turn=(p:Point,q:Point,r:Point)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  return turn(a,b,c)*turn(a,b,d)<0 && turn(c,d,a)*turn(c,d,b)<0;
}
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const center=(p:SquadPosition)=>({x:(p.left+p.right)/2,y:(p.top+p.bottom)/2});
const role=(u:Soldier)=>u.kind==="infantry" ? (u.meleeStyle==="shield"?"shield":"sword") : u.kind;
const defenders=["spearman","shield","sword","cavalry"];
const counter=(u:Soldier,v:Soldier)=>u.kind==="spearman" && v.kind==="cavalry" ||
  u.kind==="cavalry" && v.kind==="archer" || role(u)==="shield" && v.kind==="archer";
export function switchFront(old:number,next:number,tick:number,until:number,invalid=false){
  return invalid || (tick>=until && next>old*1.25);
}
export function shareLimit(u:Soldier,n:number){
  return Math.floor(n*({shield:.2,sword:.4,spearman:.25,archer:0,cavalry:0}[role(u)]));
}
export function strengthBand(r:number){
  return r<.5?0:r<.8?1:r<1.25?2:r<1.8?3:4;
}
export function sectorOf(from:Point,target:Soldier){
  const angle=Math.atan2(from.x-target.x,target.y-from.y)-target.heading;
  return (Math.round(angle*4/Math.PI)%8+8)%8;
}
function assess(p:SquadPosition,terrain:BattleTerrain,tick:number):Assessment {
  let hp=0,output=0,count=0;
  for(const u of p.living){
    const ready=(u.control?.untilTick??0)>tick ? .25:1;
    hp+=u.hp/Math.max(.1,1-u.stats.armor);
    count+=ready;
    output+=ready*u.stats.damage/Math.max(.05,u.stats.interval);
  }
  const survival=p.living.length/Math.max(1,p.squad.members.length);
  const mobility=clamp(terrain.sample(p.x,p.y).speed);
  return {strength:.25*hp/50+.25*count+.2*output/15+.1*count*survival+.05*count*mobility,
    count,dps:output,health:hp};
}
function travel(p:SquadPosition,e:SquadPosition,terrain:BattleTerrain){
  const r=Math.max(...p.living.map(u=>u.stats.radius)),to=terrain.slot(center(e),r);
  if(terrain.canMove(p,to,r))return gap(p,to);
  const path=terrain.navigation.route("allocation:"+p.squad.id+":"+e.squad.id,p,to,r,undefined,e.squad.id,true);
  return path.length ? path.reduce((n,q,i)=>n+gap(i?path[i-1]:p,q),0):Infinity;
}
const canFight=(u:Soldier,v:Soldier,terrain:BattleTerrain)=>u.attackAt>=0 && u.attackTarget===v.id ||
  gap(u,v)<=terrain.attackRange(u)+v.stats.radius && terrain.canAttack(u,v,u.kind==="archer");
const power=(s:Assessment,u:Soldier,v:Soldier)=>s.strength+.15*s.count*(counter(u,v)?1.5:counter(v,u) ? .5 : 1);
const locked=(u:Soldier)=>u.attackAt>=0 || !!u.followThrough || !!u.coast || !!u.recharge ||
  !!u.garrison || u.hero || !!u.preparingPike;
const commitment=(job:string)=>job==="support"?24:job==="flank"?16:job==="fill"?8:job==="charge"?12:15;

// One instance per battle. Assign after relief has chosen the necessary pursuers,
// before the regiment solver computes destinations. No soldier is moved here.
export class ArmyAllocation {
  private readonly orders=new Map<string,Order>();
  private readonly details=new Map<string,Detail>();
  private readonly origin=new Map<string,Point>();
  private readonly strength=new Map<number,Assessment>();
  private readonly contactAt=new Map<number,number>();
  private next=0;
  private analyze=0;
  private revision=-1;
  private roster="";
  private alarm="";
  describe(id:string){const o=this.orders.get(id);return o && {...o};}

  update(positions:readonly SquadPosition[],commands:ReadonlyMap<string,RegimentCommand>,terrain:BattleTerrain,tick:number){
    for(const c of commands.values()){
      c.armyTarget=undefined;
      c.armySector=undefined;
      c.reinforcements?.clear();
    }
    if(terrain.highland)return;
    const groups=new Map<string,Front>();
    const live=new Map(positions.map(p=>[p.squad.id,p]));
    for(const p of positions){
      const id=p.squad.regimentId;
      if(!id)continue;
      const cmd=commands.get(id);
      if(!cmd)continue;
      const g=groups.get(id)??{id,cmd,p,units:[] as Soldier[],pinned:false};
      g.units.push(...p.living);
      g.pinned ||= !!p.squad.holdArea || !!terrain.passages?.squads.has(p.squad.id);
      groups.set(id,g);
      if(!this.origin.has(id))this.origin.set(id,{x:p.x,y:p.y});
    }
    for(const id of this.orders.keys())if(!groups.has(id)){
      this.orders.delete(id);this.details.delete(id);
    }
    const roster=positions.map(p=>[p.squad.id,Math.min(3,p.living.length),p.squad.regimentId &&
      commands.get(p.squad.regimentId)?.chaseOwner].join("/")).join(",");
    const threats=new Set<number>();
    for(const a of positions)if(a.squad.kind==="archer"){
      for(const e of positions)if(e.squad.team!==a.squad.team && e.squad.kind!=="archer" &&
        e.living.some(u=>a.living.some(v=>u.attackTarget===v.id && u.attackAt>=0 ||
          gap(u,v)<=u.stats.speed*.75+u.stats.range+v.stats.radius && terrain.canMove(u,v,u.stats.radius))))
        threats.add(e.squad.id);
    }
    const alarm=[...threats].join(",");
    const changed=roster!==this.roster || this.revision!==terrain.navigation.revision || this.alarm!==alarm;
    if(changed || tick>=this.analyze){
      this.strength.clear();
      for(const p of positions)this.strength.set(p.squad.id,assess(p,terrain,tick));
      this.analyze=tick+15;
    }
    if(changed || tick>=this.next){
      this.roster=roster;this.revision=terrain.navigation.revision;this.alarm=alarm;this.next=tick+10;
      for(const team of [0,1]){
        const allies=[...groups.values()].filter(g=>g.p.squad.team===team);
        const foes=positions.filter(p=>p.squad.team!==team);
        this.assign(allies,foes,terrain,threats,tick,team);
      }
    }
    for(const g of groups.values()){
      const c=g.cmd,o=this.orders.get(g.id);
      if(g.pinned || c.standby || !o || !live.has(o.target) || c.bracing || c.flankManeuver?.mountedApproach)continue;
      if(c.chaseOwner!==undefined && live.has(c.chaseOwner))continue;
      const prior=live.get(c.targetSquad??-1);
      if(prior && prior.squad.id!==o.target && g.units.some(u=>prior.living.some(v=>canFight(u,v,terrain))))continue;
      c.armyTarget=o.target;c.armySector=o.sector;
      const detail=this.details.get(g.id);
      const target=detail && live.get(detail.target);
      if(!detail || !target || target.squad.id===o.target || c.flankManeuver || tick>=detail.until)continue;
      const goal=center(target);
      let remaining=shareLimit(g.units[0],g.units.length);
      for(const u of g.units){
        if(!remaining || !detail.members.includes(u.id) || locked(u) || c.chaseReserve?.has(u.id) ||
          (u.control?.untilTick??0)>tick || (u.castUntil??0)*20>tick || !terrain.canMove(u,goal,u.stats.radius) ||
          positions.some(e=>e.squad.team!==u.team && e.living.some(v=>canFight(u,v,terrain))))continue;
        (c.reinforcements??=new Map()).set(u.id,goal);
        remaining--;
      }
    }
  }

  private assign(allies:Front[],foes:SquadPosition[],terrain:BattleTerrain,threats:Set<number>,tick:number,team:number){
    if(!foes.length)return;
    const load=new Map<number,number>(),sectors=new Map<number,Set<number>>();
    const pending:Front[]=[];
    const routes=new Map<string,Point[]>();
    const fights=new Map<string,SquadPosition>();
    const stat=(p:SquadPosition)=>this.strength.get(p.squad.id)!;
    const reserve=(g:Front,e:SquadPosition,score:number,job:string)=>{
      const id=e.squad.id,old=this.orders.get(g.id);
      routes.set(g.id,[g.p,center(e)]);
      const used=sectors.get(id)??new Set<number>();
      const face=e.living[0],base=sectorOf(g.p,face);
      const sector=[0,1,7,2,6,3,5,4].map(n=>(base+n)%8).find(n=>!used.has(n))??base;
      used.add(sector);sectors.set(id,used);
      const amount=threats.has(id) && g.p.squad.kind==="archer" ? 0 :
        stat(g.p).count*g.units.length/g.p.living.length;
      load.set(id,(load.get(id)??0)+amount);
      this.orders.set(g.id,{target:id,sector,score,job,until:old?.target===id && old.job===job ?
        old.until:tick+commitment(job)});
    };
    for(const g of allies){
      const c=g.cmd;
      const fixed=foes.find(e=>e.squad.id===c.targetSquad);
      const engaged=(e:SquadPosition)=>g.units.some(u=>e.living.some(v=>canFight(u,v,terrain)));
      const fight=fixed && engaged(fixed)?fixed:foes.find(engaged);
      const owner=foes.find(e=>e.squad.id===c.chaseOwner);
      const riding=c.flankManeuver?.mountedApproach || c.mountedContact?.retainMarch;
      if(fight){
        fights.set(g.id,fight);
        if(g.p.squad.kind!=="archer" && !this.contactAt.has(team))this.contactAt.set(team,tick);
      }
      if(c.standby || g.pinned){this.orders.delete(g.id);this.details.delete(g.id);continue;}
      const keep=fight??owner??(c.bracing || riding || g.units.some(locked)?fixed:undefined);
      if(keep){
        reserve(g,keep,100,riding?"charge":c.bracing?"fill":"engage");
      }else pending.push(g);
    }
    const alarm=foes.some(e=>threats.has(e.squad.id));
    const cleanup=foes.every(e=>e.living.length<=3);
    const start=this.contactAt.get(team);
    const weight=cleanup?0:start===undefined?1:clamp(1-(tick-start)/60);
    const ranked=(g:Front)=>defenders.indexOf(role(g.units[0]));
    const nearest=(g:Front)=>Math.min(...foes.filter(e=>!alarm || threats.has(e.squad.id)).map(e=>gap(g.p,e)));
    pending.sort((a,b)=>(alarm?ranked(a)-ranked(b):0)||nearest(a)-nearest(b)||a.p.squad.id-b.p.squad.id);
    for(const g of pending){
      const u=g.units[0],old=this.orders.get(g.id),home=this.origin.get(g.id)!;
      const options=foes.map(e=>{
        const v=e.living[0],id=e.squad.id,invested=load.get(id)??0;
        const path=travel(g.p,e,terrain),d=gap(g.p,e),eta=path/Math.max(1,u.stats.speed);
        const available=stat(e),s=stat(g.p);
        const urgent=threats.has(id) && !invested && u.kind!=="archer" &&
          eta<=available.health/Math.max(1,s.dps*.25)+2;
        const heavy=role(v)==="shield" || v.stats.armor>=.3;
        const cap=e.living.length<=2?e.living.length:available.count*(e.living.length<=5?1.25:heavy?1.75:1.5);
        const excess=foes.length>1 && !urgent && (invested>=cap ||
          e.living.length<=2 && invested>0 && e.living.length<=g.units.length);
        const ratio=(power(s,u,v)+invested)/Math.max(.1,power(available,v,u));
        const band=strengthBand(ratio);
        const ttl=available.health/Math.max(1,invested*15);
        const late=invested>0 && eta>ttl;
        const sector=sectorOf(g.p,v);
        const occupied=sectors.get(id)?.has(sector);
        const lateral=Math.abs(center(e).x-home.x);
        const deployment=1-weight*clamp(lateral/Math.max(1,terrain.world.width*.5));
        const fit=counter(u,v)?1:counter(v,u) ? .2 : .65;
        const need=late?0:urgent?1:invested?clamp(1-invested/cap):.6;
        const crosses=[...routes.values()].some(([a,b])=>crossing(g.p,center(e),a,b));
        const routeQuality=clamp((d+1)/(path+1))*(crosses ? .25 : 1);
        const score=25/(1+eta/4)+20*deployment+20*fit+
          15*clamp(1-invested/Math.max(1,cap))+10*routeQuality+10*need;
        const job=urgent || (invested && !late && band<=1)?"support":
          u.kind==="cavalry"?"charge":occupied?"flank":"march";
        return {e,id,job,urgent,excess,late,path,score:score*(occupied ? .9 : 1)};
      }).filter(x=>Number.isFinite(x.path));
      const eligible=options.filter(x=>!x.excess && !x.late);
      const full=options.filter(x=>x.e.living.length>2);
      const pool=eligible.length?eligible:options.some(x=>!x.excess)?options.filter(x=>!x.excess):
        full.length?full:options;
      pool.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||b.score-a.score||a.id-b.id);
      let best=pool[0];
      if(!best){this.orders.delete(g.id);continue;}
      const prior=pool.find(x=>x.id===old?.target);
      if(old && prior && !switchFront(prior.score,best.score,tick,old.until,best.urgent && !prior.urgent))best=prior;
      reserve(g,best.e,best.score,best.job);
      this.details.delete(g.id);
    }
    // Only idle troops on a winning front may lend support. Count the
    // detachment against both fronts before considering the next formation.
    for(const g of allies){
      const source=fights.get(g.id),u=g.units[0],limit=shareLimit(u,g.units.length);
      if(!source || !limit || g.cmd.bracing || g.pinned || g.cmd.standby || g.cmd.chaseOwner!==undefined){
        this.details.delete(g.id);continue;
      }
      const own=stat(g.p),opp=stat(source);
      const ratio=power(own,u,source.living[0])/Math.max(.1,power(opp,source.living[0],u));
      const spare=Math.min(limit,Math.floor(own.count-opp.count*1.25));
      if(strengthBand(ratio)<3 || spare<1){this.details.delete(g.id);continue;}
      const old=this.details.get(g.id);
      const needs=foes.filter(e=>e!==source && e.living.length>2 &&
        (load.get(e.squad.id)??0)<stat(e).count*.8 && terrain.canMove(g.p,center(e),u.stats.radius) &&
        gap(g.p,e)/Math.max(1,u.stats.speed)<stat(e).health/Math.max(1,(load.get(e.squad.id)??0)*15));
      needs.sort((a,b)=>Number(threats.has(b.squad.id))-Number(threats.has(a.squad.id))||
        gap(g.p,a)-gap(g.p,b)||a.squad.id-b.squad.id);
      const dest=(old && tick<old.until && needs.find(e=>e.squad.id===old.target))||needs[0];
      if(!dest){this.details.delete(g.id);continue;}
      const available=g.units.filter(v=>!locked(v) && v.target<0 && (v.control?.untilTick??0)<=tick &&
        !foes.some(e=>e.living.some(w=>canFight(v,w,terrain))));
      const held=(v:Soldier)=>Number(old?.target===dest.squad.id && tick<old.until && old.members.includes(v.id));
      available.sort((a,b)=>held(b)-held(a)||gap(a,dest)-gap(b,dest)||a.id-b.id);
      const members=available.slice(0,spare).map(v=>v.id);
      const target=dest.squad.id;
      this.details.set(g.id,{target,members,until:old?.target===target && old.until>tick?old.until:tick+24});
      load.set(target,(load.get(target)??0)+members.length);
      load.set(source.squad.id,(load.get(source.squad.id)??0)-members.length);
    }
  }
}
