import type { BattleUnitView, Point } from "../../battle-core/domain";
import { ArmyBattle } from "../battle/army-battle";
import type { ArmyDeployment } from "../battle/contracts";
import { prototypeWorld } from "../data/prototype-terrain";
import { step0902StableTrial, v43B1Trial } from "../data/v43-tactics";
import { initialFormation } from "../progression";
import { kinds, type Appearance, type Cell, type EventSink, type Formation, type TrialMap } from "./contracts";
import { trial } from "./settings";
import type {Stage} from "./campaign";

const {width,height}=prototypeWorld;
// Clockwise quarter turn: core north is map east.
export const toCore=({x,y}:Point)=>({x:y,y:height-x});
export const toMap=({x,y}:Point)=>({x:height-y,y:x});
export function appearance(u:BattleUnitView,lod:number):Appearance {
  const kind=kinds.find(k=>k===u.archetypeId);
  const role=u.role,quality=u.visualTier;
  if (!kind||role==="hero"||(quality!==1&&quality!==2&&quality!==3&&quality!==4)) throw Error("Invalid trial identity");
  return {kind,role,quality,side:u.team===0?"left":"right",animationState:u.state,
    facing:u.heading+Math.PI/2,assetKey:kind+"/t"+quality+"/"+role,lod};
}
function cells(side:Cell["side"]):Cell[] {
  return Array.from({length:60},(_,i)=>{
    const row=i%12+1,depth=Math.floor(i/12)+1,left=side==="left";
    return {cellId:(left?"L":"R")+String(row).padStart(2,"0")+"-0"+depth,side,row,depth,enabled:true,
      frontCenter:{x:height/2+(left?-1:1)*(140+88*(depth-1)),y:width/2+(row-6.5)*78}};
  });
}
export const plain:TrialMap={mapId:"plain-test",mapVersion:"0.1",bounds:{width:height,height:width},
  cells:[...cells("left"),...cells("right")],blockedAreas:[],walkableAreas:[],elevation:[],ramps:[],visualAssetKey:"plains"};

export const defaults=(armyId:string):Formation[]=>kinds.flatMap(kind=>[1,2].map(i=>({
  armyId,formationId:armyId+"-"+kind+i,kind,quality:1 as const,soldierCount:trial.minimum
})));

export function deploy(roster:readonly Formation[],side:Cell["side"],map=plain,layout?:Readonly<Record<string,string>>):ArmyDeployment {
  const trialField=["M01","M02","M03"].includes(map.mapId)&&map.mapVersion==="0.9-L";
  const campaign=map.mapVersion==="Trial20-0.81";
  if(!campaign&&((!trialField&&(map.mapId!==plain.mapId||map.mapVersion!=="0.1"))||map.bounds.width!==height||map.bounds.height!==width||
    [map.blockedAreas,map.walkableAreas,map.ramps].some(a=>!Array.isArray(a)||a.length!==0)||
    (map.elevation.length>0&&map.mapId!=="M03")))
    throw Error("Unsupported terrain");
  if(!roster.length||roster.length>(side==="left"?trial.active:50)) throw Error("Invalid roster");
  const id=roster[0].armyId, positions:Record<string,Point>={};
  const formations=roster.map((f,i)=>{
    if(f.armyId!==id||!kinds.includes(f.kind)||![1,2,3].includes(f.quality)||Object.hasOwn(positions,f.formationId))
      throw Error("Invalid trial formation");
    const row=[5,6,4,7,3,8,2,9,1,10][i%10],depth=1+Math.floor(i/10);
    const cell=map.cells.find(c=>c.side===side&&(layout?c.cellId===layout[f.formationId]:c.row===row&&c.depth===depth));
    if(!cell?.enabled) throw Error("Unavailable cell");
    positions[f.formationId]={x:cell.frontCenter.y,y:map.bounds.width-cell.frontCenter.x};
    return {...initialFormation(f.formationId,f.kind),trialQuality:f.quality,soldierCount:f.soldierCount};
  });
  return {progress:{id,formations},positions};
}

export const fieldRules=step0902StableTrial.rulesVersion;
export function challenge(roster:readonly Formation[],sink?:EventSink,map=plain,layout?:Readonly<Record<string,string>>,stage?:Stage) {
  const profile=step0902StableTrial;
  const rules=profile.rules;
  const obstacles=map.blockedAreas.map(([a,,b])=>({
    x:a[1],y:map.bounds.width-b[0],width:b[1]-a[1],height:b[0]-a[0]
  }));
  const world={...prototypeWorld,height:map.bounds.width};
  const battle=new ArmyBattle({
    configuration:stage ? {...profile,rules:{...rules,
      balance:{...rules.balance,height:world.height},
      terrains:{...rules.terrains,plains:{...rules.terrains.plains,obstacles}}
    }} : {
      ...v43B1Trial,version:trial.version,rulesVersion:layout?"v4-army-deployment-1":trial.rulesVersion
    },
    scene:{terrain:"plains",world},seed:43,
    armies:[deploy(roster,"left",map,layout),deploy(stage?.army??defaults("red"),"right",map,stage?.positions)],
    policies:{stopOnElimination:true,unitProfile:(f,_role,_team,base)=>{
      const q=f.trialQuality;
      if(!base||!q||q===4) throw Error("Unsupported quality");
      const m=trial.factors[q];
      return {basePower:1,stats:{...base,hp:base.hp*m.hp,damage:base.damage*m.damage,
        armor:base.armor*m.armor,interval:base.interval/m.frequency,speed:base.speed*m.speed}};
    }},
  });
  if(sink){
    const keys=battle.store.units.map(u=>({armyId:u.armyId!,formationId:u.formationId!}));
    battle.events.subscribeCore(e=>sink(battle.sessionId,e,e.sourceId===null?undefined:keys[e.sourceId],
      e.targetId===null?undefined:keys[e.targetId]));
  }
  return battle;
}
