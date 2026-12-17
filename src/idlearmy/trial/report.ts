import type {ArmyBattle} from "../battle/army-battle";
import type {BattleOutcome} from "../battle/contracts";
import type {EventSink,FormationKey,Kind} from "./contracts";
import type {FieldId} from "./field";

export const label:Record<Kind,string>={shield:"盾兵",swordsman:"劍士",spearman:"長槍兵",archer:"弓兵",cavalry:"騎兵"};
export function verdict(result:BattleOutcome){
  if(result.resolution==="draw")return "平手";
  if(result.resolution==="unresolved")return "未決";
  return result.winnerArmyId==="blue"?"勝利":"敗北";
}
export type Summary=ReturnType<Recorder["finish"]>;
export class Recorder {
  constructor(private mapId:FieldId){}
  private rows=new Map<string,{dealt:number;taken:number;kills:number}>();
  private deaths=new Set<number>();
  private row(f:FormationKey){
    const key=JSON.stringify([f.armyId,f.formationId]);
    let row=this.rows.get(key);
    if(!row){row={dealt:0,taken:0,kills:0};this.rows.set(key,row)}
    return row;
  }
  consume:EventSink=(_battle,e,source,target)=>{
    if(e.type==="damage"){
      if(source)this.row(source).dealt+=e.amount;
      if(target)this.row(target).taken+=e.amount;
    }
    if(e.type==="death"&&e.targetId!==null&&!this.deaths.has(e.targetId)){
      this.deaths.add(e.targetId);
      if(source&&target&&source.armyId!==target.armyId)this.row(source).kills++;
    }
  };
  finish(b:ArmyBattle,result:BattleOutcome,stageNo=0,gold=0,iron=0){
    const rows=b.armies.flatMap(a=>a.formations.map(f=>{
      const key={armyId:a.id,formationId:f.progress.id};
      const alive=f.units.filter(u=>u.hp>0).length;
      return Object.freeze({...key,...this.row(key),battleId:b.sessionId,kind:f.progress.kind as Kind,quality:f.quality,
        total:f.units.length,alive,dead:f.units.length-alive,officer:f.officer.hp>0});
    }));
    const own=rows.filter(r=>r.armyId==="blue");
    const soldiers=own.reduce((n,r)=>n+r.total-1,0);
    const officers=own.filter(r=>r.officer).length;
    const survived=own.reduce((n,r)=>n+r.alive,0)-officers;
    return Object.freeze({result,battleId:b.sessionId,mapId:this.mapId,stageNo,gold,iron,rows:Object.freeze(rows),
      soldiers,survived,officers,officerCount:own.length,kills:own.reduce((n,r)=>n+r.kills,0)});
  }
}
