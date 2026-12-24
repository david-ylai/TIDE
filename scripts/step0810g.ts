import { Relief } from "../src/battle-core/soldier-ai/relief";
import { GlobalPursuit } from "../src/battle-core/soldier-ai/global-pursuit";
import { step0810GTrial } from "../src/idlearmy/data/v43-tactics";
import type { SpatialIndex } from "../src/battle-core/spatial-index";
import assert from "node:assert/strict";
import { ArmyAllocation, sectorOf, shareLimit, strengthBand, switchFront } from "../src/battle-core/soldier-ai/army-allocation";
import { beatsLock } from "../src/battle-core/soldier-ai/dynamic-targeting";
import type { Soldier } from "../src/battle-core/domain";
import type { SquadPosition } from "../src/battle-core/squad-tactics";
import type { RegimentCommand } from "../src/battle-core/regiment-formation";
import type { BattleTerrain } from "../src/battle-core/terrain";
import type { Point } from "../src/battle-core/domain";

assert(!beatsLock(120,100,false) && beatsLock(120.01,100,false));
assert(!switchFront(100,125,15,15) && switchFront(100,125.01,15,15));
assert(!switchFront(0,0,30,15) && switchFront(0,.1,15,15));
assert(!switchFront(10,80,23,24) && switchFront(10,80,0,24,true));
assert.deepEqual([.49,.5,.8,1.25,1.8].map(strengthBand),[0,1,2,3,4]);
const walls=new Set<number>();
const nav={revision:0,route:()=>[]};
const terrain={world:{width:960},sample:()=>({speed:1}),slot:(p:Point)=>p,
  canMove:(_a:Point,b:Point)=>!walls.has(b.x),canAttack:()=>true,isFree:()=>true,
  navigation:nav,attackRange:(u:Soldier)=>u.stats.range} as unknown as BattleTerrain;
function group(id:number,team:number,x:number,y:number,n:number,kind="infantry",style="sword"){
  const living=Array.from({length:n},(_,i)=>({id:id*100+i,squad:id,x,y,team,kind,meleeStyle:style,
    heading:team?Math.PI:0,hp:50,attackAt:-1,attackTarget:-1,target:-1,stats:{speed:50,damage:15,
    armor:0,range:15,radius:5,interval:1}}));
  return {x,y,left:x,right:x,top:y,bottom:y,living,squad:{kind,id,team,regimentId:String(id),
    members:living.map(u=>u.id)}} as unknown as SquadPosition;
}
function fixture(ps:SquadPosition[]){
  const planner=new ArmyAllocation();
  const commands=new Map(ps.map(p=>[String(p.squad.id),{} as RegimentCommand]));
  const update=(tick:number)=>planner.update(ps,commands,terrain,tick);
  const cmd=(id:number)=>commands.get(String(id))!;
  return {update,cmd,planner,commands};
}
assert.deepEqual([group(1,0,0,0,20,"infantry","shield"),group(2,0,0,0,20),
  group(3,0,0,0,20,"spearman"),group(4,0,0,0,20,"archer"),group(5,0,0,0,20,"cavalry")]
  .map(p=>shareLimit(p.living[0],20)),[4,8,5,0,0]);
const face=group(1,0,0,0,1).living[0];
assert.deepEqual(Array.from({length:8},(_,i)=>sectorOf({x:Math.sin(i*Math.PI/4),y:-Math.cos(i*Math.PI/4)},face)),
  [0,1,2,3,4,5,6,7]);
{
  const {cmd,update}=fixture([group(1,0,220,710,12),group(2,0,740,710,12),
    group(3,1,740,300,12),group(4,1,220,300,12)]);
  update(1);
  assert.equal(cmd(1).armyTarget,4);assert.equal(cmd(2).armyTarget,3);
  walls.add(220);nav.revision++;
  update(2);assert.equal(cmd(1).armyTarget,3);walls.clear();
}
{
  const ps=[group(1,0,450,650,8),group(2,0,460,650,8),group(3,0,470,650,8),
    group(4,1,450,540,1),group(5,1,470,340,16)];
  const {cmd,update,planner}=fixture(ps);
  cmd(1).chaseOwner=4;
  update(1);
  assert.equal(cmd(2).armyTarget,5);assert.equal(cmd(3).armyTarget,5);
  assert.notEqual(cmd(2).armySector,cmd(3).armySector);
  ps.shift();cmd(2).chaseOwner=4;
  update(2);
  assert.equal(planner.describe("2")?.target,4);assert.equal(cmd(3).armyTarget,5);
}
{
  const {cmd,update}=fixture([group(1,0,480,700,10,"archer"),group(2,0,290,650,10,"spearman"),
    group(3,0,515,540,10,"infantry","shield"),group(4,1,480,665,6,"cavalry"),group(5,1,500,300,15)]);
  update(1);
  assert.equal(cmd(2).armyTarget,4);
}
{
  const lead=group(1,0,430,650,20),tiny=group(2,1,430,630,3),other=group(3,1,490,490,14);
  for(const u of lead.living.slice(1))u.y+=60;
  const {cmd,update}=fixture([lead,tiny,other]);
  update(1);
  assert.equal(cmd(1).armyTarget,2);
  assert.equal(cmd(1).reinforcements?.size,8);
  assert(!cmd(1).reinforcements?.has(100));
  cmd(1).bracing=true;update(2);assert.equal(cmd(1).reinforcements?.size,0);
}
{
  const {cmd,update}=fixture([group(1,0,300,650,15,"cavalry"),group(2,1,320,320,10)]);
  cmd(1).flankManeuver={mountedApproach:true} as RegimentCommand["flankManeuver"];
  cmd(1).targetSquad=2;update(1);
  assert.equal(cmd(1).armyTarget,undefined);assert.equal(cmd(1).reinforcements,undefined);
}

// No close contacts in this fixture. Run the actual owner allocator, then
// remove the pursuer without waiting for the next allocation interval.
{
  const ps=[group(1,0,230,620,8),group(2,0,345,630,8),group(3,0,470,630,8),
    group(4,1,235,450,1),group(5,1,600,240,14)];
  const {commands,cmd,update}=fixture(ps);
  const relief=new Relief(step0810GTrial.rules);
  const index={nearby:()=>[]} as unknown as SpatialIndex;
  for(const id of [1,2,3])cmd(id).targetSquad=4;
  function advance(tick:number){
    for(const c of commands.values()){c.chaseOwner=undefined;c.reliefTarget=undefined;c.standby=false;}
    relief.update(ps,commands,terrain,tick/20,index);
    update(tick);
    for(const c of commands.values())c.targetSquad=c.chaseOwner??c.reliefTarget??c.armyTarget??c.targetSquad;
  }
  advance(1);
  assert.equal(cmd(1).chaseOwner,4);
  assert.equal(cmd(2).targetSquad,5);
  assert.equal(cmd(3).targetSquad,5);
  ps.shift();
  advance(2);
  assert.equal(cmd(2).chaseOwner,4);
  assert.equal(cmd(3).targetSquad,5);
  const chase=new GlobalPursuit(step0810GTrial.rules);
  chase.update(ps,commands,terrain,.1);
  chase.update(ps,commands,terrain,1.1);
  assert.equal(cmd(3).pursuit?.get(300)?.x,600);
}
{
  const ps=[group(1,0,220,650,10),group(2,0,670,650,10),group(3,1,220,260,1)];
  const {cmd,commands}=fixture(ps);
  const relief=new Relief(step0810GTrial.rules);
  const index={nearby:()=>[]} as unknown as SpatialIndex;
  relief.update(ps,commands,terrain,.05,index);
  assert.equal(cmd(1).chaseOwner,3);assert(cmd(2).standby);
  ps.shift();cmd(2).standby=false;
  relief.update(ps,commands,terrain,.1,index);
  assert.equal(cmd(2).chaseOwner,3);assert(!cmd(2).standby);
}

{
  // Too late to assist the already crowded front. A separated group stays
  // on a reachable alternative even when the old route is shorter.
  const a=group(1,0,330,500,18),b=group(2,0,330,750,12);
  const first=group(3,1,330,480,4),other=group(4,1,830,390,15);
  const {cmd,update}=fixture([a,b,first,other]);
  update(1);
  assert.equal(cmd(1).armyTarget,3);
  assert.equal(cmd(2).armyTarget,4);
}
{
  const a=group(1,0,400,570,4),b=group(2,1,400,550,16);
  const {cmd,update}=fixture([a,b,group(3,1,440,430,8)]);
  update(1);
  assert.equal(cmd(1).armyTarget,2);
  assert.equal(cmd(1).reinforcements?.size??0,0);
}
// Repeat fixed layouts with a covered remnant and two other fronts.
// Counts are order assignments, not elapsed steps in a full battle.
function sweep(seed:number){
  const ps=Array.from({length:6},(_,i)=>group(i+1,0,100+((seed*37+i*97)%720),740,6+i));
  ps.push(group(7,1,460,510,1+seed%2),group(8,1,220,280,18),group(9,1,730,290,18));
  const {cmd,update}=fixture(ps);
  cmd(1).chaseOwner=7;
  update(1);
  return ps.slice(1,6).map(p=>cmd(p.squad.id).armyTarget);
}
for(let i=0;i<64;i++){
  const result=sweep(i);
  assert.deepEqual(result,sweep(i));
  assert(result.every(id=>id===8 || id===9));
}

{
  // A broken route hands a living pursuer's assignment to a reachable ally.
  const ps=[group(1,0,215,650,8),group(2,0,580,650,8),group(3,1,220,310,1)];
  const {cmd,commands}=fixture(ps);
  const relief=new Relief(step0810GTrial.rules);
  const index={nearby:()=>[]} as unknown as SpatialIndex;
  const gated={canMove:(a:Point)=>a.x!==215,navigation:nav,attackRange:(u:Soldier)=>u.stats.range,
    canAttack:()=>true,slot:(p:Point)=>p} as unknown as BattleTerrain;
  relief.update(ps,commands,terrain,.05,index);
  assert.equal(cmd(1).chaseOwner,3);
  for(const c of commands.values()){c.chaseOwner=undefined;c.standby=false;}
  relief.update(ps,commands,gated,.1,index);
  assert.equal(cmd(2).chaseOwner,3);
  assert(cmd(1).standby);
}
