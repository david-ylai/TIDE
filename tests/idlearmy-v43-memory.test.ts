import {it,expect} from "vitest";
import {TrialController,type Action} from "../src/idlearmy/trial/controller";
import {stages} from "../src/idlearmy/trial/campaign";
import {field} from "../src/idlearmy/trial/field";
import {recall} from "../src/idlearmy/trial/deployment-memory";

function fixture(){
  let raw:string|null=null,seq=0;
  const storage={getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value}};
  let g=new TrialController(storage);
  type Cmd=Action extends infer A?A extends Action?Omit<A,"requestId">:never:never;
  const send=(a:Cmd,ok=true)=>{const r=g.dispatch({...a,requestId:"memory"+ ++seq});expect(r.accepted,r.reason).toBe(ok)};
  const unlock=()=>{
    send({type:"enterStage",no:1});
    const d=JSON.parse(raw!);d.state.cleared=["1","2"];
    d.state.rewards=stages.slice(0,2).map(s=>({stage:String(s.no),gold:s.gold,iron:s.iron}));d.unlocked=3;
    raw=JSON.stringify(d);g=new TrialController(storage);
  };
  return {get g(){return g},send,unlock,reload(){g=new TrialController(storage)},get raw(){return raw!},set raw(s){raw=s}};
}
it("recalls a manually adjusted global default across stages and reload while keeping three independent presets",()=>{
  const f=fixture();f.unlock();
  const {send}=f;
  send({type:"enterStage",no:1});
  const id=f.g.view.active[0];
  for(let slot=0;slot<3;slot++){
    send({type:"fieldEdit",mapId:"M01",edit:{type:"deployFormation",formationId:id,cellId:"L01-0"+(slot+2)}});
    send({type:"deploymentMemory",mapId:"M01",operation:"save",slot});
  }
  const state=f.g.view,slots=f.g.memoryStatus("M01").slots;
  expect(slots.map(s=>s!.layout[id])).toEqual(["L01-02","L01-03","L01-04"]);
  send({type:"deploymentMemory",mapId:"M01",operation:"save",slot:0},false);
  send({type:"enterStage",no:2});
  expect(f.g.placements("M02")[id]).toBe("L01-04");
  send({type:"deploymentMemory",mapId:"M02",operation:"load",slot:0});
  expect(f.g.placements("M02")[id]).toBe("L01-02");
  send({type:"fieldEdit",mapId:"M02",edit:{type:"undo"}});
  expect(f.g.placements("M02")[id]).toBe("L01-04");
  send({type:"deploymentMemory",mapId:"M02",operation:"load",slot:1});
  f.reload();send({type:"enterStage",no:3});
  expect(f.g.placements("M01")[id]).toBe("L01-03");
  expect(f.g.memoryStatus("M01").slots).toEqual(slots);
  expect(f.g.view.gold).toBe(state.gold);expect(f.g.view.iron).toBe(state.iron);
  expect(JSON.parse(f.raw).schema).toBe(2);
});
it("preserves legal positions, leaves newly selected formations in reserve, and rejects invalid recalls atomically",()=>{
  const f=fixture();f.unlock();const {send}=f;send({type:"enterStage",no:1});
  const old=f.g.placements("M01");
  send({type:"recruitFormation",kind:"shield"});
  const id=f.g.view.selected!;
  send({type:"setActive",formationId:id,active:true});
  expect(f.g.placements("M01")).toEqual(old);
  send({type:"enterStage",no:2});expect(f.g.placements("M02")).toEqual(old);
  const map=field("M02"),first=f.g.view.active[0],blocked=old[first];
  const compatible=recall(old,{...map,cells:map.cells.map(c=>c.cellId===blocked?{...c,enabled:false}:c)},f.g.view.active);
  expect(compatible.skipped).toBe(1);expect(compatible.layout[first]).toBeUndefined();
  send({type:"deploymentMemory",mapId:"M02",operation:"load",slot:0},false);
  send({type:"fieldEdit",mapId:"M02",edit:{type:"moveBatch",ids:[first],direction:"right"}},false);
  expect(f.g.placements("M02")).toEqual(old);
  send({type:"fieldEdit",mapId:"M02",edit:{type:"clear",confirmed:true}});
  expect(f.g.memoryStatus("M02").last?.total).toBe(0);
  send({type:"fieldEdit",mapId:"M02",edit:{type:"undo"}});
  expect(f.g.placements("M02")).toEqual(old);
  send({type:"deploymentMemory",mapId:"M02",operation:"auto"});
  expect(f.g.placements("M02")[id]).toBeTruthy();
});
it("migrates schema 1 without resetting economy or overwriting the old save before an accepted operation",()=>{
  const f=fixture();f.unlock();f.send({type:"enterStage",no:2});
  const id=f.g.view.active[0];
  f.send({type:"fieldEdit",mapId:"M02",edit:{type:"deployFormation",formationId:id,cellId:"L01-04"}});
  const data=JSON.parse(f.raw);data.schema=1;delete data.memory;
  f.raw=JSON.stringify(data);const old=f.raw;
  f.reload();expect(f.raw).toBe(old);expect(f.g.view.gold).toBe(data.state.gold);
  f.send({type:"enterStage",no:3});
  expect(f.g.placements("M01")[id]).toBe("L01-04");
  expect(JSON.parse(f.raw).schema).toBe(2);
});
