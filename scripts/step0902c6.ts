// Compare STEP 08 COURSE_TRACE logs from the same fixed and rotated deployments.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixedDeployments } from "./step08-scenes";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { step0902RanksTrial, step0902CoverTrial, step0902StableTrial, step0902Variants } from "../src/idlearmy/data/v43-tactics";

const profiles={ranks44:step0902RanksTrial,...step0902Variants,cover45:step0902CoverTrial};
const versions=new Set<string>();
for(const [name,c] of Object.entries(profiles)) {
  assert(!versions.has(c.version));
  versions.add(c.version);
  assert.equal(sandboxConfiguration(c.version,c.rulesVersion).configuration,c);
  assert.deepEqual(c.rules.balance,step0902RanksTrial.rules.balance);
  assert.deepEqual(c.rules.cavalryTrial,step0902RanksTrial.rules.cavalryTrial);
  if(name!=="ranks44" && name!=="cover45") {
    assert.deepEqual(c.rules.soldierAI,{...step0902RanksTrial.rules.soldierAI,bowVariant:name});
  }
}
for(const bad of [{bowRanks:undefined},{bowCover:true}] as const) {
  const c=step0902Variants.lane;
  assert.throws(()=>validateConfiguration({...c,rules:{...c.rules,soldierAI:{
    ...c.rules.soldierAI!,...bad,
  }}}));
}

type Row = {
  name:string; seed:number; win:string; ticks:number; shots:number;
  bowAlive:number; bowIdle:number; bowBlocked:number; bow235:number;
  loops:{archer:number;cavalry:number}; charge:number; repeat:number; secondHits:number;
  bowHits:number; blocks:number; digest:string;
};
const cases=[...fixedDeployments,"G3+1","G3-1","G7+1","G7-1","G9+1","G9-1","G10+1","G10-1"];
const read=(mode:string)=>{
  const lines=readFileSync(join(process.argv[2]??".",mode+".log"),"utf8").trim().split("\n");
  const rows=lines.map(line=>JSON.parse(line) as Row);
  assert.deepEqual(rows.map(r=>r.name),cases,mode);
  for (const r of rows) {
    const [key,seed]=r.name.split(":");
    assert.equal(r.seed,seed?Number(seed):key.startsWith("G")?43:0);
    assert(r.bowAlive>=r.bowIdle && r.bowIdle>=r.bowBlocked && r.bowBlocked>=0);
    assert(r.loops.archer>=0 && r.loops.cavalry>=0 && r.ticks>0 && r.digest);
  }
  return rows;
};
const base=read("ranks44");
assert.equal(step0902StableTrial,profiles.hold);
for(const mode of Object.keys(profiles)) {
  const rows=mode==="ranks44"?base:read(mode);
  if(mode==="hold") for(const [i,r] of rows.entries()) {
    assert.equal(r.digest,base[i].digest,r.name);
    assert.equal(r.win,base[i].win,r.name);
    assert.equal(r.loops.archer,0,r.name);
  }
  const sum=(select:(r:Row)=>number)=>rows.reduce((total,r)=>total+select(r),0);
  const per1000=(n:number)=>+(1000*n/sum(r=>r.bowAlive)).toFixed(3);
  const blocked=sum(r=>r.bowBlocked), shots=sum(r=>r.shots);
  console.log(JSON.stringify({mode,shots,blocked,shotsPer1000:per1000(shots),
    blockedPer1000:per1000(blocked),idlePer1000:per1000(sum(r=>r.bowIdle)),
    bowLoops:sum(r=>r.loops.archer),riderLoops:sum(r=>r.loops.cavalry),
    impacts:sum(r=>r.charge+r.repeat+r.secondHits),secondHits:sum(r=>r.secondHits),
    bowHits:sum(r=>r.bowHits),blocks:sum(r=>r.blocks),
    changed:rows.filter((r,i)=>r.digest!==base[i].digest).length,
    flipped:rows.filter((r,i)=>r.win!==base[i].win).map(r=>r.name),
    focus:rows.filter(r=>["G3","E1","E1m"].includes(r.name)).map(r=>[r.name,r.bowBlocked,r.bow235])}));
}
