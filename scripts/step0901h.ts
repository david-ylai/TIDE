import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { step0811CoordTrial } from "../src/idlearmy/data/v43-tactics";
import { SiegeSession, siegeLimitTicks, type SiegeHost, type SiegeObservation, type SiegeScene }
  from "../src/idlearmy/battle/siege-session";

const make = () => new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration:step0811CoordTrial});
const scene: SiegeScene = {
  attackerArmyId:"blue",size:"normal",city:{nodes:[],links:[],buildings:[]},
  sections:[{id:"north",length:100}],sites:[{id:"L",section:"north",heightInSoldiers:5,x:1,y:0}],
  objectives:[]
};
const empty: SiegeObservation = {
  paused:new Set(),sites:new Map(),requests:[],onWall:new Map(),wall:[],engines:[],
  clear:()=>true,passages:[],entrants:[],breakthroughPossible:true,combatPossible:false,
  forces:[],cityActors:[],progress:[],streets:{free:new Map(),blocked:new Set()},inside:false
};
const host: SiegeHost = {commit:()=>{},observe:()=>empty,orders:()=>{},finish:()=>{}};
const field = make();
assert.throws(()=>new SiegeSession(field,{...scene,attackerArmyId:"unknown"}));
assert.equal(field.configuration.rulesVersion,"v43-soldiers-27-111111");
const blue = field.armies[0].formations.flatMap(f=>f.units);
const red = field.armies[1].formations.flatMap(f=>f.units);
const foot = blue.filter(u=>u.kind==="infantry");
const session = new SiegeSession(field,scene);
assert.equal(session.reserve(foot[0].regimentId!,[{site:"L",travel:0,defense:0,congestion:0,
  crowding:0,danger:0,detour:0}]),"L");
assert.throws(()=>session.step(1,host));
const land = new Map<number,string>();
const count = Math.ceil(red.length*.4);
const order:string[]=[];
for(let tick=0;tick<3;tick++){
  if(tick===0) for(const u of foot.slice(0,count-1)) land.set(u.id,"north");
  if(tick===1) land.set(foot[count-1].id,"north");
  if(tick===2) land.clear();
  assert.equal(session.step(tick,{...host,
    commit(){order.push("damage");},
    observe(){order.push("snapshot");return {...empty,onWall:land};},
    orders(o){
      order.push("orders");
      assert.equal(o.front.gate.required,count);
      assert.equal(o.front.gate.open,tick>0);
      assert.equal(o.front.gate.landed,land.size);
    }
  }),null);
}
assert.deepEqual(order,Array(3).fill(["damage","snapshot","orders"]).flat());
assert.equal(field.tick,0);
assert.equal(field.result,null);

// Use a real V4 deployment and damage store. The fixture supplies a legal, stationary shot.
const clash=make();
const side=clash.armies[0].formations.flatMap(f=>f.units);
const target=side[0];
const reverse=new SiegeSession(clash,{...scene,attackerArmyId:clash.armies[1].id});
const artillery={id:100000,kind:"ballista" as const,x:target.x-1,y:target.y,
  hp:1,range:1.1,minRange:0,damage:target.hp,flightTicks:1,reloadTicks:10,radius:0};
let deliveries=0,finishes=0;
const combat:SiegeHost={
  commit(hits){
    if(!hits.damage.size) return;
    deliveries++;
    assert.deepEqual([...hits.damage],[[target.id,artillery.damage]]);
    for(const [id,damage] of hits.damage) clash.store.hurt(clash.store.require(id),damage,1/clash.hz);
    for(const u of side.slice(1)) clash.store.hurt(u,u.hp,1/clash.hz);
  },
  observe:()=>({...empty,engines:[artillery]}),
  orders(o){assert.equal(o.front.fire.shots[0].soldier,target.id);},
  finish(outcome){finishes++;assert.equal(outcome.winnerArmyId,clash.armies[1].id);}
};
assert.equal(reverse.step(0,combat),null);
const won=reverse.step(1,combat);
assert.equal(won?.reason,"elimination");
assert.equal(won?.seconds,1/clash.hz);
assert.equal(won?.remainingPower[0],0);
assert.equal(clash.store.alive[0],0);
assert.equal(reverse.step(2,combat),won);
assert.equal(deliveries,1);
assert.equal(finishes,1);

const timeout=new SiegeSession(make(),scene);
for(let tick=0;tick<siegeLimitTicks;tick++) assert.equal(timeout.step(tick,host),null);
const final=timeout.step(siegeLimitTicks,host);
assert.equal(final?.winnerArmyId,"red");
assert.equal(final?.seconds,90);
assert.equal(final?.reason,"timeLimit");
const failed=new SiegeSession(make(),scene);
assert.throws(()=>failed.step(0,{...host,observe:()=>({...empty,engines:[{...artillery,id:blue[0].id}]})}),/collides/);
assert.throws(()=>failed.step(0,host),/Discard/);

// No session is created on the normal field path. Reusing the same configuration has no side effects.
const independent=make();
independent.step();
assert.equal(independent.tick,1);
assert.equal(independent.result,null);
console.log("09.01-H V4 deployment, gate, artillery, army reversal, one-shot outcome, timeout and field isolation passed");
