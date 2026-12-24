import { angleDelta } from "../movement-policy";
import type { Soldier } from "../domain";
import type { BattleRules } from "../rules";

type Body = "shield" | "sword" | "spearman" | "archer" | "cavalry";
type Contact = "first" | "mutual" | "second" | "brace";
const cost = { archer:15, sword:30, shield:60, spearman:40 };
const lethalDiscount = { archer:.7, sword:.5, shield:.3, spearman:0, cavalry:.3 };
const clamp = (n:number,max:number) => Math.max(0,Math.min(max,n));

export function angleFactor(radians:number) {
  const index=Math.acos(clamp(Math.cos(radians)+1,2)-1)*4/Math.PI;
  const factors=[.25,.35,.55,.8,1];
  const i=Math.min(3,Math.floor(index));
  return factors[i]+(factors[i+1]-factors[i])*(index-i);
}

// Closing velocity already includes angle. Never apply angleFactor twice.
export function impactEnergy(before:number,body:Body,angle:number,speedRatio:number,killed:boolean,brace=false,wallCost=0) {
  if(brace)return 0;
  const closing=-Math.cos(angle)*clamp(speedRatio,1);
  const loss=body==="cavalry" ? 45+closing*(closing>=0?45:20) : cost[body]*angleFactor(angle)+
    (body==="shield"?clamp(wallCost,20):0);
  return Math.max(0,clamp(before,100)-loss*(killed?1-lethalDiscount[body]:1));
}

export const stunTicks = (energy:number) => energy>=75?0:energy>=50?1:energy>=25?2:3;

function snapshot(u:Soldier,hz:number) {
  const step=u.moving && u.intendedTravel;
  const length=step?Math.hypot(step.x,step.y):0;
  const travel=step && length ? clamp(((u.x-u.prevX)*step.x+(u.y-u.prevY)*step.y)/length,length) : 0;
  const heading=step && travel ? Math.atan2(step.x,-step.y) : u.facing??u.heading;
  const body:Body=u.kind==="infantry"?(u.meleeStyle==="shield"?"shield":"sword"):u.kind;
  return {heading,body,windup:u.attackAt>=0,speed:travel*hz,axis:u.followThrough?.heading??u.chargeHeading??u.heading,
    armed:u.kind==="cavalry" && u.chargeArmed && !u.followThrough,nominal:u.stats.speed};
}

type State = { runup:number; residual:number; first?:number; until:number };
type Sample = { tick:number; rider:number; target:number; contact:Contact; before:number; after:number;
  body:Body; angle:number; speedRatio:number; wallCost?:number; killed:boolean; eligible:boolean; stun?:number };

export function penetrationLimit(energy:number,diameter:number) {
  return diameter*(energy>=90?3:energy>=75?2.5:energy>=50?2:energy>=25?1:0);
}

// One authority per battle. Earlier profiles may opt in for observation only.
export class ChargeMomentum {
  private readonly frames=new Map<number,ReturnType<typeof snapshot>>();
  private readonly riders=new Map<number,State>();
  private readonly samples:Sample[]=[];
  private tick=0;
  private cursor=0;
  constructor(private readonly rules:BattleRules) {}

  history():ReadonlyArray<Readonly<Sample>> {
    return this.samples.slice(this.cursor).concat(this.samples.slice(0,this.cursor)).map(s=>({...s}));
  }
  state(id:number) {
    const s=this.riders.get(id);
    return s && {...s};
  }
  begin(units:readonly Soldier[],tick:number) {
    this.tick=tick;
    this.frames.clear();
    for(const u of units){
      if(u.hp<=0){this.riders.delete(u.id);continue;}
      this.frames.set(u.id,snapshot(u,this.rules.balance.hz));
      if(u.kind!=="cavalry")continue;
      const last=this.riders.get(u.id);
      if(last?.first!==undefined && tick<=last.until && u.followThrough?.first===last.first)continue;
      const runup=u.followThrough || u.coast || u.coastingStep?0:clamp(u.chargeDistance,this.rules.balance.chargeRunup);
      this.riders.set(u.id,{runup,residual:0,until:0});
    }
  }
  canFollow(id:number,first:number) {
    const s=this.riders.get(id);
    return s?.first===first && s.residual>=25 && this.tick<=s.until;
  }
  record(u:Soldier,v:Soldier,contact:Contact,wallCost=0) {
    const a=this.frames.get(u.id), b=this.frames.get(v.id), state=this.riders.get(u.id);
    if(!a || !b || !state)return;
    const second=contact==="second", brace=contact==="brace";
    // G has already qualified the first charge. Windup itself can have zero travel.
    const before=second || (brace && state.first!==undefined)?state.residual:100;
    const eligible=!brace && (!second || (state.first!==undefined && state.first!==v.id &&
      this.tick<=state.until && before>=25));
    const committed=b.armed && (!this.rules.soldierAI?.momentumImpact || b.windup);
    const angle=(committed?b.axis:b.heading)-a.axis;
    const ratio=committed?1:clamp(b.speed/Math.max(1,a.speed,a.nominal),1);
    const killed=!brace && v.hp<=0;
    const after=eligible?impactEnergy(before,b.body,angle,ratio,killed,false,wallCost):0;
    const sample={tick:this.tick,rider:u.id,target:v.id,contact,body:b.body,angle,speedRatio:ratio,before,after,killed,eligible,
      ...(wallCost?{wallCost}:{}),
      stun:b.body==="cavalry" && eligible?stunTicks(after):undefined};
    if(this.samples.length<256)this.samples.push(sample);
    else{
      this.samples[this.cursor]=sample;
      this.cursor=(this.cursor+1)%256;
    }
    const follow=!second && after>=25 && u.hp>0;
    this.riders.set(u.id,follow?{runup:0,residual:after,first:v.id,
      until:this.tick+(this.rules.soldierAI?.impact?.ticks??0)}:{runup:0,residual:0,until:0});
    return this.rules.soldierAI?.momentumImpact ? after : undefined;
  }
  end(units:readonly Soldier[]) {
    for(const u of units){
      if(u.hp<=0){this.riders.delete(u.id);continue;}
      const s=this.riders.get(u.id);
      if(s?.first!==undefined && (this.tick>=s.until || u.followThrough?.first!==s.first))
        this.riders.set(u.id,{runup:0,residual:0,until:0});
    }
  }
  finish(){
    this.frames.clear();
    this.riders.clear();
  }
}

const turnCurve=[[0,1],[15,1],[30,.95],[45,.85],[60,.7],[90,.4],[120,.15],[150,0]];
const stopCurve=[[0,1],[.1,1],[.15,.9],[.2,.75],[.25,.55],[.3,.3],[.35,0]];
function retention(curve:number[][],x:number) {
  for(let i=1;i<curve.length;i++){
    const [b,y]=curve[i], [a,z]=curve[i-1];
    if(x<=b+1e-9)return Math.abs(x-b)<1e-9?y:z+(y-z)*clamp((x-a)/(b-a),1);
  }
  return 0;
}
export const turnRetention=(degrees:number)=>retention(turnCurve,Math.abs(degrees));
export const stopRetention=(seconds:number)=>retention(stopCurve,seconds);

// Pay only the change in retention since the preceding step.
export function advanceRunup(u:Soldier,credit:number,rules:BattleRules,dt:number) {
  const {chargeRunup:limit,motionThreshold}=rules.balance;
  if(u.attackAt>=0)return false;
  const wasArmed=u.chargeArmed;
  const travel=u.moving && u.intendedTravel ? Math.min(credit,
    Math.hypot(u.intendedTravel.x,u.intendedTravel.y),u.stats.speed*(1+rules.cavalryTrial!.speedGain)*dt) : 0;
  if(travel>=Math.max(motionThreshold,u.stats.speed*dt*.25)){
    const heading=u.facing??u.heading;
    if(!u.chargeDistance || u.chargeAxis===undefined)u.chargeAxis=heading;
    // A series of steering corrections pays only for new angular extent.
    // A backward step also loses momentum relative to the last travel axis.
    const previous=u.chargeDistance>0?u.chargeTurn??0:0;
    const turn=Math.max(previous,Math.abs(angleDelta(heading,u.chargeAxis))*180/Math.PI);
    const direct=Math.abs(angleDelta(heading,u.chargeHeading??heading))*180/Math.PI;
    const keep=Math.min(direct>90?turnRetention(direct):1,turnRetention(turn)/turnRetention(previous));
    const carried=u.chargeDistance*keep;
    u.chargeDistance=Math.min(limit,carried+travel);
    u.chargeTurn=keep?turn:0;
    if(!keep)u.chargeAxis=heading;
    u.chargeHeading=heading;
    u.chargeStoppedSeconds=0;
  }else{
    const stopped=u.chargeStoppedSeconds??0;
    u.chargeStoppedSeconds=stopped+dt;
    const keep=stopRetention(stopped+dt);
    u.chargeDistance=keep?u.chargeDistance*(keep/stopRetention(stopped)):0;
    if(!keep){
      u.chargeHeading=u.chargeAxis=undefined;
      u.chargeTurn=0;
    }
  }
  u.chargeArmed=u.chargeDistance>=limit;
  return !wasArmed && u.chargeArmed;
}
