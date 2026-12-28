// Headless fixed deployments. No controller, save, rewards or player UI changes.
import { strict as assert } from "node:assert";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { automatic,field } from "../src/idlearmy/trial/field";
import { defaults,deploy } from "../src/idlearmy/trial/plain";
import { stages } from "../src/idlearmy/trial/campaign";
import { trial } from "../src/idlearmy/trial/settings";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { step0811CourseTrial,step0811CoordTrial,step0811HGTrial,step0811HFTrial,step0811HHTrial,step0811HETrial,step0811HDTrial,step0811HCTrial,step0811HBTrial,step0811GTrial,step0811FContactTrial,step0811FFastTrial,step0811FTrial,step0811ETrial,step0811CTrial,step0810HTrial,step0810GTrial,step0810FTrial,step0810ETrial,step0810DTrial,step0810CTrial,step0810BTrial,step089Trial, step088Trial, step087Trial,step086Trial,step08Trial,step07Trial,v43B1Trial } from "../src/idlearmy/data/v43-tactics";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { b1ReviewScenario } from "../src/idlearmy/data/v43-b1-review";
import { cavalryScenario,type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { unitReviewScenario } from "../src/idlearmy/data/v43-review";
import { scenarioSetup, type BattleScenario } from "../src/idlearmy/battle/scenario";
import { prototypeWorld } from "../src/idlearmy/data/prototype-terrain";

const configuration=process.env.BASE?v43B1Trial:process.env.PREVIOUS?step07Trial:process.env.PAIRED_FRONT==="course" ? step0811CourseTrial : process.env.PAIRED_FRONT==="coord" ? step0811CoordTrial : process.env.PAIRED_FRONT==="wall" ? step0811HGTrial : process.env.PAIRED_FRONT==="pikes" ? step0811HFTrial : process.env.PAIRED_FRONT==="breach" ? step0811HHTrial : process.env.PAIRED_FRONT==="batch" ? step0811HETrial : process.env.PAIRED_FRONT==="control" ? step0811HDTrial : process.env.PAIRED_FRONT==="impact" ? step0811HCTrial : process.env.PAIRED_FRONT==="runup" ? step0811HBTrial : process.env.PAIRED_FRONT==="sync" ? step0811GTrial : process.env.PAIRED_FRONT==="contact" ? step0811FContactTrial : process.env.PAIRED_FRONT==="fast" ? step0811FFastTrial : process.env.PAIRED_FRONT==="standard" ? step0811FTrial : process.env.FRONT_SCHEDULE ? step0811ETrial : process.env.MOUNTED_RECOVERY ? step0811CTrial : process.env.RECOVERY ? step0810HTrial : process.env.ALLOCATE ? step0810GTrial : process.env.WAVES ? step0810FTrial : process.env.LANES ? step0810ETrial : process.env.ENVELOP ? step0810DTrial : process.env.FRONT_RANK ? step0810CTrial : process.env.ARBITRATE ? step0810BTrial : process.env.DISTRIBUTE ? step089Trial : process.env.RETARGET ? step088Trial : process.env.PURSUIT ? step087Trial : process.env.TRACK?step086Trial:step08Trial;
function setup(key:string, seed:number) {
  if (!key.startsWith("G")) {
    const k=key.slice(0,2);
    if (k==="U3"||k==="U4"||k==="U7"){
      const original=scenarioSetup(unitReviewScenario(k));
      assert(original.configuration);
      const {rules}=original.configuration;
      return new ArmyBattle({...original,seed,configuration:{...original.configuration,
        version:configuration.version+"-"+k,tactics:configuration.tactics,
        rules:{...rules,soldierAI:configuration.rules.soldierAI}}});
    }
    const scene:BattleScenario=k==="E1"?{...cavalryScenario("K4"),armies:[
      prototypeArmy("blue",[["shield",20,480,640],["archer",15,480,770],["cavalry",15,865,715]]),
      prototypeArmy("red",[["shield",20,480,470],["archer",15,480,340],["cavalry",15,780,395]]),
    ]}:k==="T1"||k==="T2"||k==="T3"||k==="T4"||k==="T5" ?
      b1ReviewScenario(k):cavalryScenario(k as CavalryCase,key.endsWith("out"));
    const armies=scene.armies.map(a=>({...a,
      positions:key.endsWith("m")?Object.fromEntries(Object.entries(a.positions).map(([id,p])=>
        [id,{...p,x:prototypeWorld.width-p.x}])):a.positions,
      progress:{...a.progress,formations:a.progress.formations.map(f=>
        ({...f,kind:f.kind==="infantry"?"swordsman":f.kind}))}})) as unknown as BattleScenario["armies"];
    const battle=new ArmyBattle({...scenarioSetup(scene),configuration,seed,armies});
    for(const action of scene.commands??[]){
      assert(action.tick===0 && action.type==="testBlockers");
      assert(battle.changeTestBlockers([...action.obstacles]));
    }
    return battle;
  }
  const no=Number(key.slice(1));
  const stage=stages[no-1],map=field(stage.map),blue=defaults("blue");
  const layout=automatic(map,blue.map(f=>f.formationId),"left");
  return new ArmyBattle({
    configuration, scene:{terrain:"plains"}, seed,
    armies:[deploy(blue,"left",map,layout),deploy(stage.army,"right",map,stage.positions)],
    policies:{stopOnElimination:true,unitProfile:(f,_role,_team,base)=>{
      const q=f.trialQuality;
      assert(base && q && q!==4);
      const m=trial.factors[q];
      return {basePower:1,stats:{...base,hp:base.hp*m.hp,damage:base.damage*m.damage,
        armor:base.armor*m.armor,interval:base.interval/m.frequency,speed:base.speed*m.speed}};
    }},
  });
}

function run(name:string) {
  const [key,override]=name.split(":");
  const seed=override?Number(override):key.startsWith("G")?43:0;
  const b=setup(key,seed), units=b.store.units;
  const tracks=process.env.COURSE_TRACE && units.map(()=>[] as {x:number;y:number}[]);
  const loops={cavalry:0,archer:0};
  let backward=0,shots=0;
  const waits=process.env.RUNUP_WAITS?new Map<number,number>():undefined;
  let longest=0,pauses=0;
  const timings:number[]=[],digest=createHash("sha256"),first=new Map<number,number>();
  const rounds=new Map<number,number>(),secondInRound=new Set<number>();
  let repeat=0,secondHits=0;
  const firstImpact=new Map<number,{id:number;tick:number}>();
  const riders=units.filter(u=>u.kind==="cavalry"),hits=new Set<number>(),doubles=new Set<number>();
  const start=new Map(riders.map(u=>[u.id,u.x]));
  const events:number[][]=[],frames:number[][]=[],previous=new Map<number,number>();
  const trace=!!process.env.TRACE;
  const detail=process.env.AI_TRACE ? createHash("sha256") : undefined;
  let freeShared=0,freePeak=0,peak=0,shared=0,advancePeak=0,advanceShared=0,outer=0,bowHits=0,blocks=0,firstBow=0;
  let maxX=0,firstRider=0,hitCount=0;
  const edge=new Set<number>();
  b.events.subscribe(e=>{
    detail?.update(JSON.stringify([e.tick,e.type,e.sourceId,e.targetId,e.amount]));
    if(e.type==="attackStarted" && e.sourceId!==null && units[e.sourceId]?.kind==="archer")shots++;
    if(e.type==="chargeBlocked")blocks++;
    if(e.sourceId===null || e.targetId===null)return;
    const u=units[e.sourceId],v=units[e.targetId];
    if(e.type==="chargeImpact"){
      if((configuration===step0810FTrial || configuration===step0810GTrial || configuration===step0810HTrial || configuration.rules.soldierAI?.mountedRecovery)){
        const round=u.chargeRound!;
        assert(round>=1);
        if(round!==rounds.get(u.id)){
          assert.equal(round,(rounds.get(u.id)??0)+1);
          if(round>1)repeat++;
          rounds.set(u.id,round);
          firstImpact.delete(u.id);
          secondInRound.delete(u.id);
        }
      }
      assert(!secondInRound.has(u.id));
      const prior=firstImpact.get(u.id);
      if(prior){
        assert(prior.id!==v.id && e.tick>=prior.tick && e.tick-prior.tick<=6);
        doubles.add(u.id);secondInRound.add(u.id);secondHits++;
      } else firstImpact.set(u.id,{id:v.id,tick:e.tick});
      hits.add(u.id);
    }
    if(e.type!=="damage" || e.amount<=0)return;
    if(trace)events.push([e.tick,u.id,v.id,Number(e.observation?.charge??false)]);
    hitCount++;
    if(u.kind!=="cavalry")return;
    if(!first.has(u.id))first.set(u.id,e.tick);
    firstRider||=e.tick;
    if(v.kind==="archer"){bowHits++;firstBow||=e.tick}
  });
  while (b.acceptsCommands && b.tick<2400) {
    const t=performance.now();
    b.step();
    if(tracks)for(const u of units){
      if(u.hp<=0)continue;
      if(u.kind==="spearman" && u.moving && u.attackAt<0 && u.intendedTravel &&
        Math.abs(u.intendedTravel.y)>.15 && u.intendedTravel.y*Math.cos(b.view.store.units[u.id].heading)>0)backward++;
      if(u.kind!=="cavalry" && u.kind!=="archer")continue;
      const list=tracks[u.id];
      if(u.attackAt>=0 || u.followThrough || u.coast || (u.control?.untilTick??0)>b.tick ||
          u.kind==="cavalry"&&!u.chargeSpent){list.length=0;continue;}
      list.push({x:u.x,y:u.y});
      if(list.length>12){
        const a=list.shift()!;
        if(Math.hypot(u.x-a.x,u.y-a.y)<u.stats.radius &&
          list.reduce((d,p,i)=>d+Math.hypot(p.x-(list[i-1]??a).x,p.y-(list[i-1]??a).y),0)>u.stats.radius*3)
          loops[u.kind]++;
      }
    }
    if(waits)for(const u of riders){
      const free=u.hp>0 && !first.has(u.id) && !u.moving && u.attackAt<0 &&
        !u.recharge && (u.control?.untilTick??0)<=b.tick && u.cooldown<=b.time;
      const count=free?(waits.get(u.id)??0)+1:0;
      waits.set(u.id,count);
      longest=Math.max(longest,count);
      if(count===b.hz){
        pauses++;
        console.error(name,JSON.stringify(b.observeSoldier(u.id)));
      }
    }
    if(process.env.MANEUVER_TRACE) for(const r of b.describeManeuvers()??[])
      console.error(name,r.id,r.kind,r.phase,r.tick);
    timings.push(performance.now()-t);
    digest.update(JSON.stringify(units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt])));
    if(detail) {
      detail.update(JSON.stringify(units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt,u.attackTarget,u.chargeSpent,
        u.followThrough,u.stuck,u.moving,u.facing,u.heading,u.preparingPike,u.control,u.screenLost])));
      detail.update(JSON.stringify([...b.regimentalFormation.commands].map(([id,c])=>[id,c.targetSquad,c.waiting,
        c.standby,c.reliefTarget,c.flankManeuver?.phase,c.destination,c.mountedContact])));
    }
    if(trace)frames.push(units.flatMap(u=>u.hp>0?[Math.round(u.x),Math.round(u.y)]:[-1,-1]));
    for(const u of riders)if(u.hp>0 && !first.has(u.id)){
      maxX=Math.max(maxX,u.x);
      if((u.x>=b.terrain.world.width-u.stats.radius*2 && u.x>start.get(u.id)!+u.stats.radius) ||
        (u.x<=u.stats.radius*2 && u.x<start.get(u.id)!-u.stats.radius))edge.add(u.id);
      if(u.x>=b.terrain.world.width*.9)outer++;
    }
    const size=new Map<number,number>(),alive=[0,0],claims=new Map<number,number>(),moving=new Map<number,number>(),free=new Map<number,number>();
    for(const u of units)if(u.hp>0){
      size.set(u.squad,(size.get(u.squad)??0)+1);
      alive[u.team]++;
    }
    for(const s of b.squads)if(size.has(s.id)){
      const c=b.regimentalFormation.commands.get(s.regimentId!)!,id=c.targetSquad;
      if(id===undefined || !size.get(id) || size.get(id)!>2 || alive[1-s.team]<=size.get(id)!)continue;
      claims.set(id,(claims.get(id)??0)+1);
      if(!c.standby && !c.waiting && s.members.some(i=>units[i].hp>0 && units[i].moving)) {
        moving.set(id,(moving.get(id)??0)+1);
        if(!s.members.some(i=>units[i].hp>0 && (units[i].target>=0 || units[i].attackAt>=0)))
          free.set(id,(free.get(id)??0)+1);
      }
    }
    for(const [id,n] of claims)if(n>=3){
      peak=Math.max(peak,n);
      if(previous.get(id)!==b.tick-1)shared++;
      previous.set(id,b.tick);
      const advancing=moving.get(id)??0;
      advancePeak=Math.max(advancePeak,advancing);
      if(advancing>=3)advanceShared++;
      const unlocked=free.get(id)??0;
      freePeak=Math.max(freePeak,unlocked);
      if(unlocked>=3)freeShared++;
    }
  }
  assert(b.result && b.result.reason==="elimination" && !b.fault && !b.events.diagnostics.failures);
  if(trace)writeFileSync(process.env.TRACE+"-"+name+".json",JSON.stringify({key,frames,events,
    width:b.terrain.world.width,height:b.terrain.world.height,units:units.map(u=>[u.team,u.archetypeId,u.squad])}));
  timings.sort((a,b)=>a-b);
  return {name,...(tracks?{loops,backward,shots}:{}),...(waits?{longest,pauses}:{}),seed,ticks:b.tick,win:b.result.winnerArmyId,hitCount,bowHits,firstBow,firstRider,
    ...((configuration===step0810FTrial || configuration===step0810GTrial || configuration===step0810HTrial || configuration.rules.soldierAI?.mountedRecovery)?{repeat,secondHits}:{}),mounted:first.size,charge:hits.size,twice:doubles.size,blocks,peak,shared,advancePeak,advanceShared,freePeak,freeShared,
    maxX:Math.round(maxX),edge:edge.size,outer,p95:+timings[Math.ceil(.95*timings.length)-1].toFixed(3),
    ms:+timings.reduce((a,v)=>a+v,0).toFixed(1),digest:digest.digest("hex"),...(detail ? {detail:detail.digest("hex")} : {})};
}
// Inject an outer rider at the lateral boundary during the retained march.
// A normal deployment need not visit the boundary for this guard to be tested.
function edgeProbe(key:string) {
  const b=setup(key,0);
  const riders=b.store.units.filter(u=>u.kind==="cavalry");
  for(let tick=0;tick<95;tick++){
    b.step();
    const cmd=b.regimentalFormation.commands.get(riders[0].regimentId!)!;
    if(!cmd.flankManeuver?.impactLine || Math.abs(Math.sin(cmd.heading))<0.01)continue;
    const right=Math.sin(cmd.heading)>0;
    const rider=riders[0];
    rider.x=right?b.terrain.world.width-rider.stats.radius:rider.stats.radius;
    rider.chargeSpent=true;
    b.index.rebuild(b.store.units);
    b.step();
    assert(!b.fault && rider.chargeSpent);
    if(configuration===step08Trial || configuration===step086Trial || configuration===step087Trial || configuration===step088Trial || configuration===step089Trial || configuration===step0810BTrial || configuration===step0810CTrial || configuration===step0810DTrial || configuration===step0810ETrial || (configuration===step0810FTrial || configuration===step0810GTrial || configuration===step0810HTrial || configuration.rules.soldierAI?.mountedRecovery)) {
      assert(!cmd.flankManeuver && cmd.mountedContact?.rejoin && !cmd.mountedContact.retainMarch);
      assert(cmd.mountedContact.until<=b.time+1e-8);
    } else assert(cmd.mountedContact?.retainMarch);
    return;
  }
  assert.fail("No lateral impact line in "+key);
}
if(process.env.EDGE_PROBE && configuration!==v43B1Trial)
  for(const key of ["K3","K3m","E1","E1m"])edgeProbe(key);

const args=process.argv.slice(2);
const cases=args.length?args:["K4","T4","G6","K3","K4out","K4m","K3m","T4m","K1","K2","K5","K6",
  "T1","T2","T3","T5","U3","U4","U7","K4:17","T4:17","G1","G2","G3","G4","G5","G7","G8","G9","G10","E1","E1m"];
for(const name of cases) {
  const result=run(name);
  if(configuration===step08Trial || configuration===step086Trial || configuration===step087Trial || configuration===step088Trial || configuration===step089Trial || configuration===step0810BTrial || configuration===step0810CTrial || configuration===step0810DTrial || configuration===step0810ETrial || (configuration===step0810FTrial || configuration===step0810GTrial || configuration===step0810HTrial || configuration.rules.soldierAI?.mountedRecovery)) {
    // Regression bounds refer only to the fixed deployments above.
    if(!args.length || name==="E1" || name==="E1m")assert.equal(result.edge,0,name);
    if(name==="K4")assert(result.firstBow>0 && result.firstBow<88 && result.bowHits>=24);
    if(name==="K4m")assert(result.firstBow>0 && result.firstBow<89);
    if(name==="K3")assert(result.charge>=4 && result.twice>=3);
    if(name==="K5")assert(result.blocks>=7);
    if(name==="K6")assert.equal(result.charge,0);
    if(name==="T4")assert(result.ticks<495);
    if(name==="G6")assert(result.advanceShared<16);
    if((configuration===step0811CourseTrial || configuration===step0811CoordTrial) && (name==="G6" || name==="G9")){
      assert(result.advanceShared<8 && !result.freeShared);
    }
    if(configuration.rules.soldierAI?.mountedRecovery && name==="G9")assert(result.charge>=15 && result.twice>=7);
  }
  console.log(JSON.stringify(result));
}
