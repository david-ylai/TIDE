import { strict as assert } from "node:assert";
import { step0902StableTrial, step0811CoordTrial, step0811CourseTrial, step0902ReentryTrial, step0902TurnTrial, step0902RunupTrial, step0902ApproachTrial, step0902StrikeTrial, step0902TransitTrial, step0902RecoveryTrial, step0902ContinuityTrial, step0902RoutesTrial, step0902HandoffTrial, step0902FocusTrial } from "../src/idlearmy/data/v43-tactics";
import { fixedBattle, fixedDeployments } from "./step08-scenes";

function trace(name:string, version:27|28|29|30|31|32|33|34|35|36|37|38|39|46) {
  const [key,override]=name.split(":");
  const seed=override?Number(override):key.startsWith("G")?43:0;
  const b=fixedBattle(key,seed,version===46?step0902StableTrial:version===27?step0811CoordTrial:version===28?step0811CourseTrial:version===29?step0902ReentryTrial:version===30?step0902TurnTrial:version===31?step0902RunupTrial:version===32?step0902ApproachTrial:version===33?step0902StrikeTrial:version===34?step0902TransitTrial:version===35?step0902RecoveryTrial:version===36?step0902ContinuityTrial:version===37?step0902RoutesTrial:version===38?step0902HandoffTrial:step0902FocusTrial, reverseBlue);
  const units=b.store.units, riders=units.filter(u=>u.kind==="cavalry");
  let repeats=0, secondHits=0;
  const rounds=new Map<number,number>();
  const first=new Map<number,{tick:number;enemy:number}>();
  const wipe=new Map<number,number>();
  const hits=new Map<number,{tick:number;enemy:number;target:number}[]>();
  b.events.subscribe(e=>{
    if(e.type==="chargeImpact" && e.sourceId!==null){
      const u=units[e.sourceId], round=u.chargeRound!;
      if(rounds.get(u.id)===round)secondHits++;
      else if(round>1)repeats++;
      rounds.set(u.id,round);
    }
    if(e.type!=="damage" || e.amount<=0 || e.sourceId===null || e.targetId===null)return;
    const u=units[e.sourceId],v=units[e.targetId];
    if(u.kind!=="cavalry" || u.team===v.team || v.squad<0)return;
    if(!first.has(u.squad))first.set(u.squad,{tick:e.tick,enemy:v.squad});
    if(!hits.has(u.id))hits.set(u.id,[]);
    hits.get(u.id)!.push({tick:e.tick,enemy:v.squad,target:v.id});
  });
  const live = () => new Set(units.filter(u=>u.hp>0 && u.squad>=0).map(u=>u.squad));
  const teamOf=new Map(units.map(u=>[u.squad,u.team]));
  let alive=live();
  const before=riders.map(u=>({x:u.x,y:u.y}));
  function sample(u:typeof riders[number],i:number) {
    const cmd=u.regimentId?b.regimentalFormation.commands.get(u.regimentId):undefined;
    const target=units[u.target];
    const order=cmd?.targetSquad;
    return {t:b.tick,x:u.x,y:u.y,mx:before[i].x,my:before[i].y,
      order,valid:order!==undefined && alive.has(order) && teamOf.get(order)!==u.team,target:u.target,
      lock:target?.hp>0 && target.team!==u.team?target.squad:undefined,
      intent:u.movementIntent,wait:u.movementWait,attack:u.attackAt>=0,
      run:u.chargeRound,armed:!!u.chargeArmed,spent:!!u.chargeSpent,
      follow:!!u.followThrough,coast:!!u.coast,controlled:(u.control?.untilTick??0)>b.tick,
      heading:u.heading,goal:u.chargeGoal && {...u.chargeGoal},avoid:!!u.avoidance};
  }
  const tracks=riders.map(()=>[] as ReturnType<typeof sample>[]);
  while(b.acceptsCommands && b.tick<2400){
    b.step(false,{begin(phase){
      if(phase==="collision")riders.forEach((u,i)=>{before[i]={x:u.x,y:u.y};});
    },end(){}});
    const now=live();
    for(const id of alive)if(!now.has(id))wipe.set(id,b.tick);
    alive=now;
    riders.forEach((u,i)=>{
      if(u.hp<=0)return;
      tracks[i].push(sample(u,i));
      if(process.env.RIDER===String(u.id))console.error(JSON.stringify({version,name,...tracks[i].at(-1),obs:b.observeSoldier(u.id)}));
    });
  }
  assert(b.result && b.result.reason==="elimination" && !b.fault && !b.events.diagnostics.failures);
  const rows=riders.map((u,i)=>{
    const encounter=first.get(u.squad);
    const end=encounter && wipe.get(encounter.enemy);
    return {id:u.id,squad:u.squad,team:u.team,r:u.stats.radius,encounter,end,hits:hits.get(u.id)??[],frames:tracks[i]};
  });
  return {name,version,ridersHit:rounds.size,repeats,secondHits,hz:b.hz,ticks:b.tick,win:b.result.winnerArmyId,rows};
}

type Row=ReturnType<typeof trace>["rows"][number];
type Frame=Row["frames"][number];
const distance=(a:Frame,b:Frame)=>Math.hypot(a.x-b.x,a.y-b.y);
const free=(p:Frame)=>p.spent && !p.attack && !p.follow && !p.coast && !p.controlled;

// Use the same overlapping windows as step08. A wipe at W is resolved after
// motion, so W can be the origin but never a movement step in a post-wipe window.
function measure(row:Row, ticks:number, hz:number){
  const {frames,hits,encounter,end,id,squad}=row;
  const wipe=end??Infinity;
  const last=frames.at(-1)?.t??0;
  const eligible=wipe<ticks && last>=wipe;
  assert(!frames.length || frames.length===last);
  const direct=eligible && hits.some(h=>h.enemy===encounter?.enemy && h.tick<=wipe);
  const mixed=eligible && hits.some(h=>h.enemy!==encounter?.enemy && h.tick<=wipe);
  const until=wipe+4*hz;
  const after=eligible?frames.filter(p=>p.t>wipe && p.t<=until):[];
  const lock=eligible?frames.find(p=>p.t>wipe && p.lock!==undefined && p.lock!==encounter?.enemy)?.t:undefined;
  const next=eligible?hits.find(h=>h.tick>wipe && h.enemy!==encounter?.enemy)?.tick:undefined;
  const windows={before:0,crossing:0,after:0,late:0};
  const spans:{from:number;to:number}[]=[];
  let streak=0;
  for(const [i,p] of frames.entries()){
    streak=free(p)?streak+1:0;
    if(streak<13 || distance(frames[i-12],p)>=row.r)continue;
    let path=0;
    for(let j=i-11;j<=i;j++)path+=distance(frames[j-1],frames[j]);
    if(path<=3*row.r)continue;
    const from=p.t-12;
    if(p.t<=wipe)windows.before++;
    else if(from<wipe)windows.crossing++;
    else if(p.t>until)windows.late++;
    else {
      windows.after++;
      const prior=spans.at(-1);
      if(prior && from<=prior.to)prior.to=p.t;
      else spans.push({from,to:p.t});
    }
  }
  const bouts=spans.map(({from,to})=>{
    const moves=frames.slice(from,to);
    assert.equal(moves.length,to-from);
    return {from,to,orders:[...new Set(moves.map(p=>p.order))],
      turns:moves.filter(p=>p.wait==="turn").length,body:moves.filter(p=>p.wait==="body").length,
      armed:moves.some(p=>p.armed),locked:moves.some(p=>p.lock!==undefined),
      push:moves.reduce((sum,p)=>sum+Math.hypot(p.x-p.mx,p.y-p.my),0),
      path:moves.reduce((sum,p)=>sum+distance(frames[p.t-2],p),0),
      net:distance(frames[from-1],frames[to-1])};
  });
  const delay=eligible && next!==undefined && next<=until ? next-wipe : undefined;
  // W+1 to the step before the next hit. Exclude windup, control and charge tails from stationary counts.
  const waiting=after.filter(p=>p.t<(next??Infinity));
  const turnWait=waiting.filter(p=>p.wait==="turn").length;
  const bodyWait=waiting.filter(p=>p.wait==="body").length;
  const stationary=waiting.filter(p=>distance(p,frames[p.t-2])<.12 && free(p)).length;
  return {delay,turnWait,bodyWait,stationary,id,squad,encounter,end,last,eligible,direct,mixed,order:after[0]?.order,
    observed:after.length>0,assigned:after[0]?.valid===true,lock,locked:lock!==undefined && lock<=until,next,
    hit:next!==undefined && next<=until,censored:last<until && next===undefined,
    windows,bouts};
}

function report(b:ReturnType<typeof trace>){
  const {name,version,hz,ticks,win}=b;
  const rows=b.rows.map(u=>measure(u,ticks,hz));
  const active=rows.filter(u=>u.eligible);
  const clean=active.filter(u=>u.direct && !u.mixed);
  const bouts=active.flatMap(u=>u.bouts);
  const sum=(k:keyof typeof rows[number]["windows"])=>rows.reduce((s,u)=>s+u.windows[k],0);
  const counts={
    ridersHit:b.ridersHit,secondHits:b.secondHits,repeats:b.repeats,
    hitDelay:active.reduce((n,u)=>n+(u.delay??0),0),
    turnWait:active.reduce((n,u)=>n+u.turnWait,0),bodyWait:active.reduce((n,u)=>n+u.bodyWait,0),
    stationary:active.reduce((n,u)=>n+u.stationary,0),
    before:sum("before"),crossing:sum("crossing"),after:sum("after"),late:sum("late"),
    squads:new Set(active.map(u=>u.squad)).size,eligible:active.length,
    observed:active.filter(u=>u.observed).length,assigned:active.filter(u=>u.assigned).length,
    locked:active.filter(u=>u.locked).length,hits:active.filter(u=>u.hit).length,
    censored:active.filter(u=>u.censored).length,
    bouts:bouts.length,turns:bouts.filter(p=>p.turns>0).length,
    pushed:bouts.filter(p=>p.push>1e-6).length,armed:bouts.filter(p=>p.armed).length,
    stable:bouts.filter(p=>p.orders.length===1).length,
    clean:clean.length,cleanLoops:clean.filter(u=>u.bouts.length).length,
    cleanHits:clean.filter(u=>u.hit).length,
  };
  assert(counts.assigned<=counts.observed && counts.observed<=counts.eligible);
  if(name==="K6")assert.equal(counts.eligible,0);
  if(version===34 && reverseBlue && ["G10", "G7", "G9"].includes(name)){
    // Original V33 had 8, 4 and 5 post-wipe bouts respectively.
    const baseline = name==="G10" ? 8 : name==="G7" ? 4 : 5;
    assert(counts.bouts < baseline);
    assert(counts.hits >= (name==="G9" ? 1 : 6));
    const watched = name==="G10" ? [301,318] : name==="G7" ? [267] : [115];
    for (const id of watched) assert(active.some(u => u.id===id && !u.bouts.length));
  }
  if(version>=35 && reverseBlue && /^G(?:[1-9]|10)$/.test(name)){
    // All ten reversed G deployments, default seed. Keep the V34 hits
    // in each affected deployment while removing post-wipe windows.
    assert.equal(counts.after,0);
    const floor:Record<string,number>={G7:6,G8:11,G9:2,G10:6};
    assert(counts.hits >= (floor[name] ?? 0));
  }
  if(version>=36 && !reverseBlue && name==="G5"){
    const rider=active.find(u => u.id===258);
    assert(rider?.hit && !rider.bouts.length && counts.hits>=5);
  }
  if(version===30){
    if(name==="G2")assert(counts.turnWait<128 && counts.hits>=7);
    if(name==="T1")assert(active.some(u=>u.id===54 && u.hit && !u.bouts.length));
    if(name==="G7")assert([265,271].every(id=>active.some(u=>u.id===id && u.hit)));
  }
  if(version===29 && name==="T1"){
    const rider=active.find(u=>u.id===54);
    assert(rider && !rider.bouts.length && rider.next!==undefined);
  }
  if(version===29 && name==="G7")assert(active.some(u=>u.id===271 && u.hit));
  return {name,version,...(reverseBlue ? {reverseBlue:true} : {}),hz,ticks,win,counts,
    examples:rows.filter(u=>process.env.ALL_RIDERS==="1" || u.bouts.length || String(u.id)===process.env.RIDER)};
}

const args=process.argv.slice(2);
const reverseBlue=process.env.REVERSE_BLUE==="1";
const versions=process.env.STABLE46==="1" ? [46] as const : process.env.FOCUS39==="1" ? [39] as const : process.env.HANDOFF38==="1" ? [38] as const : process.env.ROUTES37==="1" ? [37] as const : process.env.CONTINUITY36==="1" ? [36] as const : process.env.RECOVERY35==="1" ? [35] as const : process.env.TRANSIT34==="1" ? [34] as const : process.env.STRIKE33==="1" ? [33] as const : process.env.APPROACH32==="1" ? [32] as const : process.env.RUNUP31==="1" ? [31] as const : process.env.ROLLING_TURN==="1" ? [30] as const : process.env.REENTRY==="1" ? [29] as const : [27,28] as const;
if (reverseBlue) {
  assert(args.length && args.every(name => /^G(?:[1-9]|10)(?::[0-9]+)?$/.test(name)), "Specify G scenes for reversed slots");
  assert(versions.every(v => v === 32 || v === 33 || v === 34 || v === 35 || v === 36 || v === 37 || v === 38 || v === 39 || v === 46), "Select a profile from APPROACH32 through STABLE46");
}
for(const version of versions){
  const totals:Record<string,number>={};
  for(const name of args.length?args:fixedDeployments){
    const result=report(trace(name,version));
    console.log(JSON.stringify(result));
    for(const [key,value] of Object.entries(result.counts))totals[key]=(totals[key]??0)+value;
  }
  if(!args.length && version===29){
    // Compare to A.0 V28. Do not accept fewer loops at the cost of losing contacts.
    assert.equal(totals.eligible,232);
    assert(totals.bouts<7 && totals.hits>=145 && totals.repeats>=7);
    assert.equal(totals.assigned,totals.observed);
  } else if(!args.length && version===30){
    // V29 comparison. Waiting less must not cost follow-up hits.
    assert(totals.turnWait<1720 && totals.stationary<2888 && totals.hits>=149);
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
  } else if(!args.length && version===31){
    // V30 had 4 repeat rounds, 135 follow-through hits and 8 folded windows.
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
    assert(totals.repeats>=7 && totals.secondHits>=135 && totals.hits>=158);
    assert(totals.bouts<=4 && totals.after<8);
  } else if(!args.length && version===32){
    // Keep V31's offensive opportunities while removing post-wipe folds.
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
    assert.equal(totals.after,0);
    assert(totals.hits>=160 && totals.repeats>=9 && totals.secondHits>=139);
    assert(totals.turnWait<=722 && totals.stationary<=1617);
  } else if(!args.length && version===33){
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
    assert.equal(totals.after,0);
    assert(totals.hits>160 && totals.repeats>=9 && totals.secondHits>=139);
    assert(totals.turnWait<712 && totals.ridersHit>=258);
  } else if(!args.length && version===34){
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
    assert.equal(totals.after,0);
    assert(totals.hits>=161 && totals.repeats>=9 && totals.secondHits>=141);
    assert(totals.turnWait<=670 && totals.ridersHit>=260);
  } else if(!args.length && version>=35){
    assert.equal(totals.eligible,232);
    assert.equal(totals.assigned,totals.observed);
    assert.equal(totals.after,0);
    assert(totals.hits>=166 && totals.repeats>=9 && totals.secondHits>=141);
    assert(totals.ridersHit>=260);
  } else if(!args.length){
    // Fixed reference only. A future ruleset must use a separate baseline.
    assert.equal(totals.before+totals.crossing+totals.after+totals.late,version===27?135:72);
    assert.deepEqual([totals.eligible,totals.after,totals.bouts,totals.cleanLoops],
      version===27?[214,29,17,15]:[232,11,7,7]);
  }
  console.log(JSON.stringify({version,totals}));
}
