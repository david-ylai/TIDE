import {describe,expect,it} from "vitest";
import {TrialController,type Action} from "../src/idlearmy/trial/controller";
import {challenge,defaults,deploy,plain,toCore,toMap,appearance} from "../src/idlearmy/trial/plain";
import {kinds} from "../src/idlearmy/trial/contracts";

function session(){
  const game=new TrialController();
  let n=0;
  const send=(action:Action extends infer A ? A extends Action ? Omit<A,"requestId">:never:never)=>
    game.dispatch({...action,requestId:String(++n)});
  return {game,send,formationId:game.view.selected!};
}
describe("C army trial",()=>{
  it("starts paid, retains identity, rejects malformed and duplicate requests",()=>{
    const {game,send,formationId}=session();
    expect(game.view).toMatchObject({gold:3400,iron:1200,invested:6600});
    expect(game.view.active).toHaveLength(10);
    const before=game.view;
    for(const count of [0,11,-1,NaN,Infinity,1.2])
      expect(send({type:"expandFormation",formationId,count}).accepted).toBe(false);
    expect(game.view).toEqual(before);
    const a={type:"expandFormation",formationId,count:2,requestId:"repeat"} as const;
    expect(game.dispatch(a).accepted).toBe(true);
    expect(game.dispatch(a)).toEqual(game.dispatch(a));
    expect(game.view.gold).toBe(3280);
    for(let i=0;i<3;i++)expect(send({type:"promoteFormation",formationId}).accepted).toBe(i<2);
    expect(game.view.iron).toBe(900);
    expect(game.view.formations[0]).toEqual({armyId:"blue",formationId,kind:"swordsman",quality:3,soldierCount:12});
    send({type:"expandFormation",formationId,count:"max"});
    expect(send({type:"expandFormation",formationId,count:1}).accepted).toBe(false);
  });
  it("settles signed conversion deltas and resets without compounding",()=>{
    const {game,send}=session(),formationId=game.view.formations[2].formationId;
    send({type:"expandFormation",formationId,count:"max"});
    send({type:"promoteFormation",formationId});
    for(const [kind,charge] of [["archer",60],["cavalry",660],["shield",-510]] as const){
      const gold=game.view.gold;
      expect(send({type:"convertFormation",formationId,kind}).accepted).toBe(true);
      expect(game.view.gold).toBe(gold-charge);
      expect(game.view.formations[2]).toMatchObject({formationId,kind,quality:2,soldierCount:20});
    }
    const before=game.view;
    send({type:"convertFormation",formationId,kind:"shield"});
    send({type:"resetArmy",confirmed:false,restore:false});
    expect(game.view).toEqual(before);
    for(const restore of [false,false,true,true]){
      send({type:"resetArmy",confirmed:true,restore});
      expect(game.view).toMatchObject({gold:restore?3400:10000,iron:1200,fees:[]});
      expect(game.view.active.length).toBe(restore?10:0);
    }
  });
  it("separates ownership, deployment and available funds",()=>{
    const {game,send}=session();
    for(const kind of kinds)expect(send({type:"recruitFormation",kind}).accepted).toBe(true);
    const before=game.view;
    send({type:"recruitFormation",kind:"shield"});
    send({type:"convertFormation",kind:"cavalry",formationId:before.formations[0].formationId});
    expect(game.view).toEqual(before);
    for(const [i,f] of before.formations.slice(10).entries())
      expect(send({type:"setActive",formationId:f.formationId,active:true}).accepted).toBe(i<2);
    // Independent budget fixture: 18 T1 formations exceed the actual playtest budget.
    game["state"].gold=5000;
    for(let i=0;i<4;i++)expect(send({type:"recruitFormation",kind:"shield"}).accepted).toBe(i<3);
    expect(game.view.formations.length).toBe(18);
    for(const f of game.view.formations.slice(0,4))for(let i=0;i<2;i++)send({type:"promoteFormation",formationId:f.formationId});
    const noIron=game.view;
    send({type:"promoteFormation",formationId:noIron.formations[5].formationId});
    expect(game.view).toEqual(noIron);
  });
  it("uses a reversible map, real profiles, individual officers and events",()=>{
    const roster=defaults("blue");
    const p=plain.cells[4].frontCenter;
    expect(toMap(toCore(p))).toEqual(p);
    expect(deploy(roster,"left").positions[roster[0].formationId]).toEqual(toCore(p));
    expect(()=>deploy(roster,"left",{...plain,blockedAreas:[[]]})).toThrow();
    const base=challenge(roster);
    expect(base.store.units.filter(u=>u.team===0)).toHaveLength(110);
    const full=Array.from({length:12},(_,i)=>({...roster[i%10],formationId:String(i),soldierCount:20,quality:3 as const}));
    let events=0;
    const b=challenge(full,()=>events++);
    const blue=b.view.store.units.filter(u=>u.team===0);
    expect(blue).toHaveLength(252);
    expect(blue.filter(u=>appearance(u,1).role==="officer")).toHaveLength(12);
    for(const u of blue.slice(0,2)){
      const stats=base.store.units[0].stats;
      expect(u.stats.hp).toBeCloseTo(stats.hp*1.55);
      expect(u.stats.damage).toBeCloseTo(stats.damage*1.5);
      expect(u.stats.armor).toBeCloseTo(stats.armor*1.5);
      expect(u.stats.interval).toBeCloseTo(stats.interval/1.06);
      expect(u.stats.speed).toBe(stats.speed);
      expect(appearance(u,0).quality).toBe(3);
    }
    for(let i=0;i<100;i++)b.step();
    expect(events).toBeGreaterThan(0);
  },30000);
  it("keeps reserves out, fights to resolution and restores without rewards",()=>{
    const {game,send,formationId}=session();
    send({type:"recruitFormation",kind:"archer"});
    send({type:"convertFormation",formationId,kind:"cavalry"});
    send({type:"expandFormation",formationId,count:1});
    const before=game.view;
    send({type:"startBattle"});
    expect(game.battlefield!.store.units.filter(u=>u.team===0)).toHaveLength(111);
    expect(game.hz).toBe(20);
    expect(game.rulesVersion).toBe("v4-army-quality-playtest-1");
    expect(game.battlefield!.store.units[0].kind).toBe("cavalry");
    expect(send({type:"convertFormation",formationId,kind:"shield"}).accepted).toBe(false);
    for(let i=0;i<2400&&!game.result;i++)game.step();
    expect(game.result).toBeTruthy();
    send({type:"returnArmy"});
    expect(game.view.formations).toEqual(before.formations);
    expect(game.view.gold).toBe(before.gold);
    send({type:"setActive",formationId:before.selected!,active:true});
    send({type:"startBattle"});
    const blue=game.battlefield!.store.units.filter(u=>u.team===0);
    expect(blue).toHaveLength(122);
    expect(blue.every(u=>u.hp===u.stats.hp)).toBe(true);
  },30000);
});
