import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { BattlePhase,BattleStepObserver,MovementPart } from "../src/battle-core/observation";
import { stressBattle } from "./soldier-stress";

type Parts=Partial<Record<MovementPart,number>>;
type Row={tick:number;total:number;movement:number;parts:Parts;searches:number;steps:number};
const sum=(xs:number[])=>xs.reduce((a,b)=>a+b,0);
const round=(n:number)=>Number(n.toFixed(4));
function stats(xs:number[]){
  const sorted=xs.slice().sort((a,b)=>a-b);
  return {mean:round(sum(xs)/xs.length),p95:round(sorted[Math.ceil(.95*xs.length)-1]),
    max:round(sorted[sorted.length-1])};
}

class Probe implements BattleStepObserver {
  private phase?:BattlePhase;
  private part?:MovementPart;
  private start=0;
  private since=0;
  private row!:Row;
  readonly rows:Row[]=[];
  begin(phase:BattlePhase){
    const now=performance.now();
    if(!this.phase){
      this.start=now;
      this.row={tick:this.rows.length+1,total:0,movement:0,parts:{},searches:0,steps:0};
    }
    if(this.phase==="movement"){
      this.split(now);
      this.row.movement=now-this.movementStart;
    }
    if(phase==="movement"){
      this.movementStart=this.since=now;
      this.part="prepare";
    }
    this.phase=phase;
  }
  private movementStart=0;
  private split(now:number,next?:MovementPart){
    const key=this.part!;
    const parts=this.row.parts;
    parts[key]=(parts[key]??0)+now-this.since;
    this.since=now;
    this.part=next;
  }
  movement(next:MovementPart){
    this.split(performance.now(),next);
    if(next==="mountedSearch")this.row.searches++;
    if(next==="step")this.row.steps++;
  }
  end(){
    this.row.total=performance.now()-this.start;
    this.rows.push(this.row);
    this.phase=undefined;
  }
}

function summarize(rows:Row[]){
  const movement=rows.map(r=>r.movement),total=rows.map(r=>r.total);
  const keys=new Set(rows.flatMap(r=>Object.keys(r.parts) as MovementPart[]));
  const parts=[...keys].map(key=>{
    const xs=rows.map(r=>r.parts[key]??0);
    return {key,...stats(xs),percent:round(100*sum(xs)/sum(movement))};
  }).sort((a,b)=>b.percent-a.percent);
  const worst=rows.reduce((a,b)=>a.total>b.total?a:b);
  return {ticks:rows.length,total:stats(total),movement:stats(movement),over50:total.filter(t=>t>50).length,
    searches:sum(rows.map(r=>r.searches)),moveStepCalls:sum(rows.map(r=>r.steps)),
    parts,worstTick:worst.tick,worstParts:Object.entries(worst.parts).sort((a,b)=>b[1]-a[1]).slice(0,4)};
}

function run(n:number,ticks:number,profile:boolean){
  const b=stressBattle(n),probe=profile?new Probe():undefined;
  const hash=createHash("sha256"),durations:number[]=[];
  assert.equal(b.hz,20);
  for(let i=0;i<ticks;i++){
    assert(b.acceptsCommands);
    const start=performance.now();
    b.step(false,probe);
    durations.push(performance.now()-start);
    assert(!b.fault);
    // The state comparison runs outside all timing intervals.
    hash.update(JSON.stringify(b.store.units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt,
      u.attackTarget,u.chargeRound,u.chargeDistance,u.chargeSpent])));
  }
  if(probe){
    assert.equal(probe.rows.length,ticks);
    for(const r of probe.rows){
      assert(r.total>=r.movement && r.movement>0);
      assert(Math.abs(sum(Object.values(r.parts))-r.movement)<1e-5);
      assert(r.parts.prepare!==undefined && r.parts.units!==undefined);
    }
  }
  return {hash:hash.digest("hex"),report:b.exportAI("json"),rows:probe?.rows,wall:stats(durations)};
}

const sizes=process.argv.slice(2).map(Number);
const ticks=Number(process.env.TICKS??120);
assert(Number.isSafeInteger(ticks) && ticks>0);
for(const n of sizes.length?sizes:[50,100,200,300,500,1000]){
  assert([50,100,200,300,500,1000].includes(n));
  const measured=run(n,ticks,true);
  const rows=measured.rows!;
  const control=process.env.CONTROL==="1"?run(n,ticks,false):undefined;
  if(control){
    assert.equal(control.hash,measured.hash);
    assert.equal(control.report,measured.report);
  }
  const search=rows.filter(r=>r.searches),other=rows.filter(r=>!r.searches);
  console.log(JSON.stringify({n,hash:measured.hash,report:JSON.parse(measured.report!),wall:measured.wall,
    control:control?.wall,all:summarize(rows),search:search.length?summarize(search):null,
    other:other.length?summarize(other):null,rows:process.env.ROWS==="1"?rows:undefined}));
}
