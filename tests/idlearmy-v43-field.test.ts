import {it,expect} from "vitest";
import {TrialController} from "../src/idlearmy/trial/controller";
import {field,type FieldId,type Edit} from "../src/idlearmy/trial/field";
import {Camera} from "../src/idlearmy/trial/projection";
import {verdict} from "../src/idlearmy/trial/report";
import {toMap,challenge,defaults} from "../src/idlearmy/trial/plain";

function setup(){
  let i=0;
  const g=new TrialController();
  const edit=(edit:Edit,mapId:FieldId="M01")=>g.dispatch({type:"fieldEdit",edit,mapId,requestId:String(++i)}).accepted;
  return {g,edit};
}
it("keeps maps isolated; refuses enemy drops, preserves withdrawals and removes stale selections",()=>{
  const {g,edit}=setup(),[a,b]=g.view.active;
  const base=g.placements("M01");
  expect(edit({type:"deployFormation",formationId:a,cellId:"R01-01"})).toBe(false);
  expect(edit({type:"swapFormation",formationId:a,otherId:b})).toBe(true);
  expect(g.placements("M01")[a]).toBe(base[b]);
  expect(g.placements("M02")).toEqual(base);
  edit({type:"undo"});expect(g.placements("M01")).toEqual(base);
  edit({type:"withdrawFormation",formationId:a});
  expect(g.placements("M01")[a]).toBeUndefined();
  expect(edit({type:"clear",confirmed:false})).toBe(false);
  edit({type:"clear",confirmed:true});
  expect(g.dispatch({type:"fight",mapId:"M01",requestId:"empty"}).accepted).toBe(false);
  edit({type:"restore"});
  g.dispatch({type:"setActive",formationId:a,active:false,requestId:"remove"});
  for(const id of ["M01","M02"] as const)expect(g.placements(id)[a]).toBeUndefined();
});
it("uses 50 reversible slots per side and sampled heights without tactics modifiers",()=>{
  const map=field("M03"),cam=new Camera(map);
  cam.width=844;cam.height=390;
  cam.move({x:150,y:180},{x:215,y:165},1.8);
  expect(map.cells.length).toBe(100);
  for(const c of map.cells)expect(cam.cellAt(cam.project(c.frontCenter))?.cellId).toBe(c.cellId);
  expect(map.sample(672,182.4)).toBeCloseTo(.4*960/14*Math.cos(35*Math.PI/180));
  const army=Array.from({length:12},(_,i)=>({...defaults("blue")[i%10],kind:"cavalry" as const,formationId:String(i),soldierCount:20}));
  const b=challenge(army,undefined,map,Object.fromEntries(army.map((f,i)=>[f.formationId,map.cells[49-i].cellId])));
  expect(b.view.store.alive[0]).toBe(252);
});
it("records all three battles from actual placements, damage and unique casualties",()=>{
  const {g,edit}=setup();
  const results=[];
  for(const mapId of ["M01","M02","M03"] as const){
    const id=g.view.active[0];
    edit({type:"deployFormation",formationId:id,cellId:"L05-02"},mapId);
    expect(g.dispatch({type:"fight",mapId,requestId:mapId}).accepted).toBe(true);
    expect(g.battlefield!.tick).toBe(0);
    expect(g.battlefield!.store.alive[0]).toBe(110);
    const p=toMap(g.battlefield!.store.units[0]);
    expect(p.x).toBe(field(mapId).cells[14].frontCenter.x);
    for(let i=0;i<2400&&!g.result;i++)g.step();
    const r=g.recent[0];
    expect(r.mapId).toBe(mapId);
    expect(r.soldiers).toBe(100);
    for(const team of ["blue","red"]){
      const rows=r.rows.filter(f=>f.armyId===team),enemy=r.rows.filter(f=>f.armyId!==team);
      const units=g.battlefield!.store.units.filter(u=>u.armyId===team);
      expect(rows.reduce((s,f)=>s+f.taken,0)).toBeCloseTo(units.reduce((s,u)=>s+u.stats.hp-u.hp,0));
      expect(rows.reduce((s,f)=>s+f.kills,0)).toBe(enemy.reduce((s,f)=>s+f.dead,0));
      expect(rows.reduce((s,f)=>s+f.dealt,0)).toBeCloseTo(enemy.reduce((s,f)=>s+f.taken,0));
    }
    results.push(r.result);
    expect(verdict({...r.result,resolution:"draw"})).toBe("平手");
    expect(verdict({...r.result,resolution:"unresolved"})).toBe("未決");
    g.step();expect(g.recent[0]).toBe(r);
    g.dispatch({type:"retryBattle",requestId:"again"+mapId,battleId:r.battleId});
    expect(g.battlefield!.sessionId).not.toBe(r.battleId);
    expect(g.battlefield!.tick).toBe(0);
    expect(toMap(g.battlefield!.store.units[0])).toEqual(p);
    g.dispatch({type:"returnArmy",requestId:"back"+mapId});
  }
  expect(results[1]).toEqual(results[0]);
  expect(g.recent.length).toBe(3);
  expect(g.view.gold).toBe(3400);
},60000);
it.each([true,false])("uses actual decisive outcomes, elite=%s",elite=>{
  const {g,edit}=setup();
  for(const id of g.view.active.slice(elite?0:1)){
    if(!elite)edit({type:"withdrawFormation",formationId:id});
    else if(g.view.iron>=300){
      for(let i=0;i<2;i++)g.dispatch({type:"promoteFormation",formationId:id,requestId:id+i});
      g.dispatch({type:"expandFormation",formationId:id,count:"max",requestId:id});
    }
  }
  g.dispatch({type:"fight",mapId:"M01",requestId:"go"});
  for(let i=0;i<2400&&!g.result;i++)g.step();
  expect(verdict(g.result!)).toBe(elite?"勝利":"敗北");
  expect(g.recent[0].soldiers).toBe(elite?140:10);
},30000);
