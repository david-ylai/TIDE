import {it,expect} from "vitest";
import {TrialController,type Action} from "../src/idlearmy/trial/controller";
import {stages,saveKey} from "../src/idlearmy/trial/campaign";
import {trial} from "../src/idlearmy/trial/settings";
import {automatic,field} from "../src/idlearmy/trial/field";

it("does not overwrite an incompatible save or a newer campaign from another tab",()=>{
  let raw:string|null=null;
  const storage={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s}};
  const first=new TrialController(storage),second=new TrialController(storage);
  first.dispatch({type:"recruitFormation",kind:"shield",requestId:"one"});
  const saved=raw;
  second.dispatch({type:"recruitFormation",kind:"cavalry",requestId:"two"});
  expect(raw).toBe(saved);
  expect(second.saveWarning).toBeTruthy();
  raw='{"schema":99}';
  const incompatible=new TrialController(storage);
  incompatible.dispatch({type:"resetArmy",restore:true,confirmed:true,requestId:"three"});
  expect(incompatible.saveWarning).toBeTruthy();
  expect(raw).toBe('{"schema":99}');
});

it("clears the twenty stages through battle only, preserving purchases, placements and first clears across reloads",async()=>{
  const data=new Map<string,string>();
  const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,s:string)=>{data.set(k,s)}};
  let g=new TrialController(storage),serial=0;
  type Cmd=Action extends infer A?A extends Action?Omit<A,"requestId">:never:never;
  function send(a:Cmd,ok=true){
    const r=g.dispatch({...a,requestId:String(++serial)});
    expect(r.accepted,r.reason).toBe(ok);
  }
  function play(win:boolean,retry=false){
    const {gold,iron,cleared}=g.view,stage=g.stage!;
    if(retry)send({type:"retryBattle",battleId:g.recent[0].battleId});
    else send({type:"fight",mapId:stage.map});
    expect(g.rulesVersion).toBe("v43-soldiers-46-hold-111111");
    const started=performance.now();
    for(let i=0;i<2400&&!g.result;i++)g.step();
    if(stage.no===10)console.log("Stage 10 simulation ms",Math.round(performance.now()-started));
    const r=g.recent[0];
    console.log(stage.no,r.result.winnerArmyId,r.result.seconds,r.rows.filter(f=>f.armyId==="blue").reduce((a,f)=>a+f.alive,0),r.gold,r.iron);
    expect(r.result.winnerArmyId).toBe(win?"blue":"red");
    const first=win&&cleared.length<stage.no;
    g.step();
    expect(g.view.gold).toBe(gold+(first?stage.gold:0));
    expect(g.view.iron).toBe(iron+(first?stage.iron:0));
    expect(g.view.cleared.length).toBe(cleared.length+Number(first));
  }
  send({type:"enterStage",no:2},false);
  send({type:"enterStage",no:1});
  const formationId=g.view.active[0];
  send({type:"fieldEdit",mapId:"M01",edit:{type:"clear",confirmed:true}});
  send({type:"fieldEdit",mapId:"M01",edit:{type:"deployFormation",formationId,cellId:"L03-02"}});
  g=new TrialController(storage);send({type:"enterStage",no:1});
  expect(g.placements("M01")).toEqual({[formationId]:"L03-02"});
  play(false);play(false,true);
  send({type:"returnArmy"});send({type:"enterStage",no:2},false);
  send({type:"resetArmy",confirmed:true,restore:true});
  for(const stage of stages){
    await new Promise(resolve=>setTimeout(resolve,0));
    if(stage.no===2)for(const kind of ["archer","spearman"] as const){
      send({type:"recruitFormation",kind});
      send({type:"setActive",formationId:g.view.selected!,active:true});
    }
    if(stage.no>=3){
      for(const quality of [1,2] as const)for(const f of g.view.formations){
        if(f.quality===quality&&g.view.iron>=trial.promotion[quality])send({type:"promoteFormation",formationId:f.formationId});
      }
      for(const f of g.view.formations){
        if(f.soldierCount<20&&g.view.gold>=trial.prices[f.kind][1]*(20-f.soldierCount))
          send({type:"expandFormation",formationId:f.formationId,count:"max"});
      }
    }
    send({type:"enterStage",no:stage.no});
    if(stage.no===1)send({type:"fieldEdit",mapId:stage.map,edit:{type:"deployFormation",formationId,cellId:"L03-02"}});
    if(stage.no===2){
      const before=g.placements(stage.map),added=g.view.active.filter(id=>!before[id]);
      const fill=automatic(field(stage.map),added,"left",before);
      for(const id of added)send({type:"fieldEdit",mapId:stage.map,edit:{type:"deployFormation",formationId:id,cellId:fill[id]}});
    }
    if(stage.no===3)expect(g.placements(stage.map)[formationId]).toBe("L03-02");
    play(true);
    if(stage.no===1)play(true,true);
    const saved=g.view;
    g=new TrialController(storage);
    expect(g.view).toEqual(saved);
  }
  send({type:"enterStage",no:1});
  expect(g.placements("M01")[formationId]).toBe("L03-02");
  play(true);
  expect(g.view.rewards.length).toBe(20);
  expect([...data.keys()]).toEqual([saveKey]);
},800000);

it("loads every Trial20 variant, including the tenth-clear save from the original trial",()=>{
  expect(stages.map(s=>s.map)).toEqual("01 02 03 04 09 05 07 08 06 10 08 09 07 08 12 06 10 11 08 13".split(" ").map(n=>"M"+n));
  let raw:string|null=null;
  const storage={getItem:()=>raw,setItem:(_:string,s:string)=>{raw=s}};
  const first=new TrialController(storage);
  first.dispatch({type:"enterStage",no:1,requestId:"seed"});
  const base=JSON.parse(raw!);
  for(const s of stages){
    const map=field(s.map,s.no);
    expect(map.visualAssetKey).toBe("grassland/"+s.no);
    expect(map.cells.filter(c=>c.enabled&&c.side==="left")).toHaveLength(60);
    if(s.no>2)expect(map.blockedAreas.length).toBeGreaterThan(0);
    const state=structuredClone(base);
    state.state.cleared=stages.slice(0,s.no-1).map(x=>String(x.no));
    state.state.rewards=stages.slice(0,s.no-1).map(x=>({stage:String(x.no),gold:x.gold,iron:x.iron}));
    state.unlocked=s.no===11?10:s.no;
    raw=JSON.stringify(state);
    const g=new TrialController(storage);
    expect(g.saveWarning).toBeFalsy();
    expect(g.dispatch({type:"enterStage",no:s.no,requestId:"go"}).accepted).toBe(true);
    expect(g.dispatch({type:"fight",mapId:s.map,requestId:"start"}).accepted).toBe(true);
    expect(g.rulesVersion).toBe("v43-soldiers-46-hold-111111");
    for(let i=0;i<3;i++)g.step();
    expect(g.battlefield!.tick).toBe(3);
  }
},120000);
