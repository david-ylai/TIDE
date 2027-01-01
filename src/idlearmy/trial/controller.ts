import { kinds, type Formation, type Kind, type FutureAction } from "./contracts";
import { challenge, defaults } from "./plain";
import {DeploymentPlan,field,titles,automatic,type FieldId,type Edit,type Layout} from "./field";
import {Recorder,type Summary} from "./report";
import { trial, cost, conversion } from "./settings";
import {stages,saveKey,current,type Stage} from "./campaign";
import {emptyMemory,readMemory,recall,validSlot,type FormationMemory} from "./deployment-memory";

export type Action = FutureAction | ({requestId:string} & (
  | {type:"recruitFormation";kind:Kind}
  | {type:"selectFormation"|"promoteFormation";formationId:string}
  | {type:"setActive";formationId:string;active:boolean}
  | {type:"convertFormation";formationId:string;kind:Kind}
  | {type:"expandFormation";formationId:string;count:number|"max"}
  | {type:"resetArmy";confirmed:boolean;restore:boolean}
  | {type:"startBattle"|"returnArmy"}
  | {type:"enterStage";no:number}
  | {type:"fieldEdit";mapId:FieldId;edit:Edit}
  | {type:"deploymentMemory";mapId:FieldId;operation:"save"|"load"|"default"|"auto";slot?:number;overwrite?:boolean}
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
  private plans=new Map<string,DeploymentPlan>();
  private selectedStage?:Stage;
  private memory:FormationMemory=emptyMemory();
  get stage(){return this.selectedStage}
  private recording?:Recorder;
  private reports:Summary[]=[];
  get recent():readonly Summary[]{return [...this.reports]}
  private plan(id:FieldId){
    const key=this.stage?String(this.stage.no):id;
    let p=this.plans.get(key);
    if(!p){
      p=new DeploymentPlan(field(id,this.stage?.no));
      const last=this.stage?this.memory.last:null;
      p.sync(this.state.active,last===null);
      if(last!==null){
        const compatible=recall(last,p.map,this.state.active).layout;
        p.load({layout:compatible,saved:compatible});
      }
      this.plans.set(key,p);
    }
    return p;
  }
  placements(id:FieldId){return this.plan(id).layout}
  memoryStatus(id:FieldId){
    const map=field(id,this.stage?.no),summary=(layout:Layout|null)=>layout===null?null:recall(layout,map,this.state.active);
    return {last:summary(this.memory.last),slots:this.memory.slots.map(summary)};
  }
  private state=initial(true,[],[]);
  private version=0;
  private battle?:ReturnType<typeof challenge>;
  private receipts=new Map<string,{signature:string;result:Readonly<Receipt>}>();
  private last:string|null=null;
  saveWarning="";
  constructor(private storage?:Pick<Storage,"getItem"|"setItem">){
    if(!storage)return;
    try{
      this.last=storage.getItem(saveKey);
      if(this.last===null)return;
      const data=JSON.parse(this.last),s:State=data.state;
      const ids=new Set(s.formations.map(f=>f.formationId));
      if(![1,2].includes(data.schema)||!Number.isSafeInteger(data.version)||data.version<0||
        ![s.gold,s.iron].every(n=>Number.isSafeInteger(n)&&n>=0)||
        s.formations.length>trial.owned||ids.size!==s.formations.length||
        s.formations.some(f=>!/^F\d+$|^blue-[a-z]+[12]$/.test(f.formationId)||f.armyId!=="blue"||!kinds.includes(f.kind)||
          ![1,2,3].includes(f.quality)||!Number.isInteger(f.soldierCount)||f.soldierCount<10||f.soldierCount>20)||
        s.active.length>trial.active||new Set(s.active).size!==s.active.length||s.active.some(k=>!ids.has(k))||
        !Array.isArray(s.fees)||s.cleared.length>stages.length||s.cleared.length!==s.rewards.length||
        s.cleared.some((k,i)=>k!==String(i+1)||s.rewards[i].stage!==k||s.rewards[i].gold!==stages[i].gold||s.rewards[i].iron!==stages[i].iron)||
        data.unlocked!==current(s.cleared)&&!(s.cleared.length===10&&data.unlocked===10))throw Error("Invalid campaign");
      for(const stage of stages){
        const key=String(stage.no);
        if(!data.plans[key])continue;
        const plan=new DeploymentPlan(field(stage.map,stage.no));
        plan.sync(s.active);plan.load(data.plans[key]);
        this.plans.set(key,plan);
      }
      // Keep the original save key and economy. A v1 save had no global last-use
      // timestamp; migrate its highest previously entered stage's current plan.
      if(data.schema===2)this.memory=readMemory(data.memory);
      else {
        const last=[...stages].reverse().find(stage=>this.plans.has(String(stage.no)));
        if(last)this.memory.last=this.plans.get(String(last.no))!.layout;
      }
      this.state=s;this.version=data.version;
    }catch{
      this.plans.clear();this.memory=emptyMemory();this.storage=undefined;
      this.saveWarning="無法讀取存檔，已保留原檔，本次進度不儲存";
    }
  }
  private persist(){
    if(!this.storage)return;
    try{
      if(this.storage.getItem(saveKey)!==this.last){
        this.saveWarning="另一頁已更新存檔，請重新整理";return;
      }
      const plans=Object.fromEntries([...this.plans].map(([k,p])=>[k,p.snapshot()]));
      const raw=JSON.stringify({schema:2,version:this.version,state:this.state,unlocked:current(this.state.cleared),plans,memory:this.memory});
      this.storage.setItem(saveKey,raw);
      this.last=raw;this.saveWarning="";
    }catch{this.saveWarning="儲存失敗，請檢查瀏覽器儲存空間"}
  }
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
      const s=this.state,stage=this.stage,key=String(stage?.no);
      const first=stage&&this.result.winnerArmyId==="blue"&&!s.cleared.includes(key);
      if(first){
        s.cleared.push(key);
        s.rewards.push({stage:key,gold:stage.gold,iron:stage.iron});
        s.gold+=stage.gold;s.iron+=stage.iron;
        this.version++;this.persist();
      }
      this.reports=[this.recording.finish(this.battle,this.result,stage?.no,first?stage.gold:0,first?stage.iron:0),...this.reports.slice(0,4)];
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
      if(a.type==="resetArmy"){this.plans.clear();this.memory=emptyMemory()}
      if(a.type==="setActive"){
        for(const p of this.plans.values())p.sync(draft.active,!this.stage&&this.memory.last===null);
        if(this.memory.last!==null)this.memory.last=Object.freeze(Object.fromEntries(Object.entries(this.memory.last).filter(([id])=>draft.active.includes(id))));
      }
      this.state=draft;this.version++;
      this.persist();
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
    if(a.type==="enterStage"){
      if(!Number.isInteger(a.no)||a.no<1||a.no>current(s.cleared))return "關卡尚未解鎖";
      if(!s.active.length)return "請先選入出戰方陣";
      this.selectedStage=stages[a.no-1];
      // A new entry / retry from the world map recalls the latest default, not
      // the old per-stage arrangement. Invalid locations remain in reserve.
      this.plans.delete(String(a.no));
      const plan=this.plan(this.selectedStage.map);
      if(this.memory.last===null)this.memory.last=plan.layout;
      return;
    }
    if(a.type==="fieldEdit"||a.type==="fight"||a.type==="deploymentMemory"){
      if((this.storage&&!this.stage)||(this.stage&&a.mapId!==this.stage.map))return "請先選擇關卡";
      if(!Object.hasOwn(titles,a.mapId))return "戰場無效";
      if(a.type==="fight")return this.fight(a.mapId);
      const plan=this.plan(a.mapId);
      if(a.type==="deploymentMemory"){
        if(a.operation==="save"){
          if(!validSlot(a.slot)||!Object.keys(plan.layout).length)return "請先部署並選擇有效配置";
          if(this.memory.slots[a.slot]&&a.overwrite!==true)return "請確認覆存";
          this.memory.slots[a.slot]=Object.freeze({...plan.layout});
          return;
        }
        if(a.operation==="auto"){
          if(!s.active.length)return "尚無出戰方陣";
          if(!plan.replace(automatic(plan.map,s.active,"left")))return "無法自動部署";
          this.memory.last=plan.layout;return;
        }
        const item=a.operation==="default"?this.memory.last:
          a.operation==="load"&&validSlot(a.slot)?this.memory.slots[a.slot]:null;
        if(item===null)return "尚無可套用配置";
        const compatible=recall(item,plan.map,s.active);
        if(!compatible.count&&compatible.total)return "此配置無可用位置，原配置保留";
        if(!plan.replace(compatible.layout))return "無法套用配置";
        // Passive recall never overwrites a slot. Loading a manual slot is
        // an explicit layout change and becomes the next-stage default.
        if(a.operation==="load")this.memory.last=plan.layout;
        return;
      }
      if(!plan.edit(a.edit))return "無法執行此布陣操作";
      if(this.stage)this.memory.last=plan.layout;
      return;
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
    const battle=challenge(front,recorder.consume,plan.map,plan.layout,this.stage);
    plan.save();
    this.recording=recorder;
    this.battle=battle;
  }
}
