import { kinds, type Formation, type Kind, type FutureAction } from "./contracts";
import { challenge, defaults } from "./plain";
import {DeploymentPlan,field,titles,type FieldId,type Edit} from "./field";
import {Recorder,type Summary} from "./report";
import { trial, cost, conversion } from "./settings";

export type Action = FutureAction | ({requestId:string} & (
  | {type:"recruitFormation";kind:Kind}
  | {type:"selectFormation"|"promoteFormation";formationId:string}
  | {type:"setActive";formationId:string;active:boolean}
  | {type:"convertFormation";formationId:string;kind:Kind}
  | {type:"expandFormation";formationId:string;count:number|"max"}
  | {type:"resetArmy";confirmed:boolean;restore:boolean}
  | {type:"startBattle"|"returnArmy"}
  | {type:"fieldEdit";mapId:FieldId;edit:Edit}
  | {type:"fight";mapId:FieldId}));
interface Receipt {requestId:string;accepted:boolean;reason?:string;version:number}
interface Reward {stage:string;gold:number;iron:number}
interface State {
  formations:Formation[];active:string[];selected:string|null;gold:number;iron:number;
  fees:number[];rewards:Reward[];cleared:string[];
}
function initial(restore:boolean,rewards:Reward[],cleared:string[]):State {
  const formations=restore?defaults("blue"):[];
  return {formations,active:formations.map(f=>f.formationId),selected:formations[0]?.formationId??null,
    gold:trial.initial.gold+rewards.reduce((s,r)=>s+r.gold,0)-formations.reduce((s,f)=>s+cost(f.kind,f.soldierCount),0),
    iron:trial.initial.iron+rewards.reduce((s,r)=>s+r.iron,0),fees:[],rewards,cleared};
}
export class TrialController {
  private plans=new Map<FieldId,DeploymentPlan>();
  private recording?:Recorder;
  private reports:Summary[]=[];
  get recent():readonly Summary[]{return [...this.reports]}
  private plan(id:FieldId){
    let p=this.plans.get(id);
    if(!p){
      p=new DeploymentPlan(field(id));
      p.sync(this.state.active);this.plans.set(id,p);
    }
    return p;
  }
  placements(id:FieldId){return this.plan(id).layout}
  private state=initial(true,[],[]);
  private version=0;
  private battle?:ReturnType<typeof challenge>;
  private receipts=new Map<string,{signature:string;result:Readonly<Receipt>}>();
  get view(){
    const s=this.state;
    return Object.freeze({...s,formations:Object.freeze(s.formations.map(f=>Object.freeze({...f}))),
      active:Object.freeze([...s.active]),fees:Object.freeze([...s.fees]),cleared:Object.freeze([...s.cleared]),
      rewards:Object.freeze(s.rewards.map(r=>Object.freeze({...r}))),version:this.version,
      invested:s.formations.reduce((n,f)=>n+cost(f.kind,f.soldierCount),0)});
  }
  get battlefield(){return this.battle?.view}
  get hz(){
    if(!this.battle)throw Error("No active battle");
    return this.battle.hz;
  }
  get rulesVersion(){return this.battle?.configuration.rulesVersion}
  get result(){return this.battle?.result}
  step(){
    if(!this.battle||this.battle.result)return;
    this.battle.step();
    if(this.recording&&this.result){
      this.reports=[this.recording.finish(this.battle,this.result),...this.reports.slice(0,4)];
      this.recording=undefined;
    }
  }
  dispatch(a:Action):Readonly<Receipt>{
    const requestId=a.requestId;
    const reject=(reason:string)=>({requestId,accepted:false,reason,version:this.version});
    if(typeof requestId!=="string"||!requestId.trim())return reject("缺少操作識別");
    const signature=JSON.stringify(a);
    const old=this.receipts.get(requestId);
    if(old)return old.signature===signature?old.result:reject("重複的操作識別");
    const draft=structuredClone(this.state);
    const reason=this.change(draft,a);
    if(!reason){
      if(a.type==="resetArmy")this.plans.clear();
      if(a.type==="setActive")for(const p of this.plans.values())p.sync(draft.active);
      this.state=draft;this.version++;
    }
    const result=Object.freeze(reason?reject(reason):{requestId,accepted:true,version:this.version});
    this.receipts.set(requestId,{signature,result});
    return result;
  }
  private change(s:State,a:Action):string|undefined {
    if(a.type==="returnArmy"){
      if(!this.battle)return "尚未開戰";
      this.battle=undefined;
      this.recording=undefined;
      return;
    }
    if(a.type==="retryBattle"){
      if(!this.result||this.battle?.sessionId!==a.battleId||this.reports[0]?.battleId!==a.battleId)return "戰場已失效";
      return this.fight(this.reports[0].mapId);
    }
    if(this.battle)return "戰鬥中無法更動軍團";
    if(a.type==="fieldEdit"||a.type==="fight"){
      if(!Object.hasOwn(titles,a.mapId))return "戰場無效";
      if(a.type==="fight")return this.fight(a.mapId);
      return this.plan(a.mapId).edit(a.edit)?undefined:"無法執行此布陣操作";
    }
    if(a.type==="startBattle"){
      if(!s.active.length)return "請先選入出戰方陣";
      this.battle=challenge(s.active.map(id=>s.formations.find(f=>f.formationId===id)!));
      return;
    }
    if(a.type==="resetArmy"){
      if(a.confirmed!==true||typeof a.restore!=="boolean")return "請確認重置";
      Object.assign(s,initial(a.restore,s.rewards,s.cleared));
      return;
    }
    if(a.type==="recruitFormation"){
      if(!kinds.includes(a.kind))return "兵種無效";
      if(s.formations.length>=trial.owned)return "持有已達上限";
      s.gold-=cost(a.kind,trial.minimum);
      s.selected="F"+(this.version+1);
      s.formations.push({armyId:"blue",formationId:s.selected,kind:a.kind,quality:1,soldierCount:trial.minimum});
    }else{
      if(!("formationId" in a))return "功能尚未開放";
      const i=s.formations.findIndex(f=>f.formationId===a.formationId);
      const f=s.formations[i];
      if(!f)return "找不到方陣";
      switch(a.type){
        case "selectFormation":s.selected=f.formationId;break;
        case "setActive":
          if(typeof a.active!=="boolean"||a.active===s.active.includes(f.formationId))return "出戰名單未變更";
          if(a.active&&s.active.length>=trial.active)return "出戰已達上限";
          s.active=a.active?[...s.active,f.formationId]:s.active.filter(id=>id!==f.formationId);
          break;
        case "expandFormation":{
          const room=trial.maximum[f.quality]-f.soldierCount,n=a.count==="max"?room:a.count;
          if(!Number.isSafeInteger(n)||n<=0||n>room)return room?"擴編人數無效或超過上限":"方陣已滿編";
          s.gold-=trial.prices[f.kind][1]*n;
          s.formations[i]={...f,soldierCount:f.soldierCount+n};
          break;
        }
        case "promoteFormation":
          if(f.quality!==1&&f.quality!==2)return "試玩品質已達上限";
          s.iron-=trial.promotion[f.quality];
          s.formations[i]={...f,quality:f.quality===1?2:3};
          break;
        case "convertFormation":{
          if(!kinds.includes(a.kind)||f.kind===a.kind)return "請選擇其他兵種";
          const {charge,fee}=conversion(f,a.kind);
          s.gold-=charge;s.fees.push(fee);
          s.formations[i]={...f,kind:a.kind};
          break;
        }
        default:return "功能尚未開放";
      }
    }
    if(!Number.isSafeInteger(s.gold)||s.gold<0)return "金幣不足";
    if(!Number.isSafeInteger(s.iron)||s.iron<0)return "鐵礦不足";
  }
  private fight(id:FieldId){
    const plan=this.plan(id),front=plan.roster(this.state.formations);
    if(!front.length)return "請先部署至少一陣";
    const recorder=new Recorder(id);
    const battle=challenge(front,recorder.consume,plan.map,plan.layout);
    plan.save();
    this.recording=recorder;
    this.battle=battle;
  }
}
