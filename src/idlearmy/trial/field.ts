import type {TrialMap,Formation} from "./contracts";
import {plain} from "./plain";

export const titles={M01:"開闊草原",M02:"農田平原",M03:"丘陵"};
export type FieldId=keyof typeof titles;
export type Layout=Readonly<Record<string,string>>;
export type Field=TrialMap & {mapId:FieldId;sample:(x:number,y:number)=>number};

// Integration fixtures only. Replace with calibrated V0.9 data, never use M07 modifiers.
export function field(mapId:FieldId):Field{
  if(!Object.hasOwn(titles,mapId))throw Error("Unknown field");
  const hills=mapId==="M03"?[[545,300],[575,650]]:[];
  // 84 leaves 84 at depth five: four mounted pitches + radius + terrain margin.
  const cells=plain.cells.map(c=>({...c,frontCenter:{...c.frontCenter,
    x:plain.bounds.width/2+(c.side==="left"?-1:1)*(140+84*(c.depth-1))}}));
  return {...plain,cells,mapId,mapVersion:"integration-1",visualAssetKey:"trial/"+mapId,
    elevation:hills.map(([x,y])=>({area:[[x-48,y-48],[x+48,y-48],[x+48,y+48],[x-48,y+48]],height:26})),
    sample(x,y){
      let z=0;
      for(const [cx,cy] of hills){
        const t=Math.max(0,Math.min(1,(120-Math.max(Math.abs(x-cx),Math.abs(y-cy)))/72));
        z=Math.max(z,26*t*t*(3-2*t));
      }
      return z;
    }};
}

export function automatic(map:TrialMap,ids:readonly string[],side:"left"|"right",existing:Layout={}){
  const slots=map.cells.filter(c=>c.side===side&&c.enabled).sort((a,b)=>a.depth-b.depth||
    Math.abs(a.row-5.5)-Math.abs(b.row-5.5)||a.row-b.row);
  const out:Record<string,string>={...existing};
  for(const id of ids){
    const free=slots.find(c=>!Object.values(out).includes(c.cellId));
    if(!free)throw Error("No free cell");
    out[id]=free.cellId;
  }
  return Object.freeze(out);
}

export type Edit=
 | {type:"deployFormation";formationId:string;cellId:string}
 | {type:"swapFormation";formationId:string;otherId:string}
 | {type:"withdrawFormation";formationId:string}
 | {type:"clear";confirmed:boolean}
 | {type:"undo"|"restore"};
export class DeploymentPlan {
  private history:Layout[]=[];
  private saved:Layout={};
  private members:string[]=[];
  private current:Layout={};
  get layout(){return this.current}
  constructor(readonly map:Field){}
  sync(ids:readonly string[]){
    const added=ids.filter(id=>!this.members.includes(id));
    if(!added.length&&ids.length===this.members.length)return;
    const keep=(a:Layout)=>Object.fromEntries(Object.entries(a).filter(([id])=>ids.includes(id)));
    this.current=automatic(this.map,added,"left",keep(this.current));
    this.saved=this.members.length?automatic(this.map,added,"left",keep(this.saved)):this.current;
    this.members=[...ids];
    this.history=[];
  }
  save(){this.saved=this.current}
  edit(a:Edit):boolean{
    const next={...this.current};
    if("formationId" in a&&!this.members.includes(a.formationId))return false;
    switch(a.type){
      case "undo":{
        const last=this.history.pop();
        if(!last)return false;
        this.current=last;
        return true;
      }
      case "restore":this.history.push(this.current);this.current=this.saved;return true;
      case "clear":
        if(a.confirmed!==true)return false;
        this.history.push(this.current);this.current=Object.freeze({});return true;
      case "withdrawFormation":
        if(!next[a.formationId])return false;
        delete next[a.formationId];break;
      case "swapFormation":
        if(!this.members.includes(a.otherId)||!next[a.formationId]||!next[a.otherId]||a.otherId===a.formationId)return false;
        [next[a.formationId],next[a.otherId]]=[next[a.otherId],next[a.formationId]];break;
      case "deployFormation":
        if(!this.map.cells.some(c=>c.enabled&&c.side==="left"&&c.cellId===a.cellId)||
          Object.values(next).includes(a.cellId))return false;
        next[a.formationId]=a.cellId;break;
      default:return false;
    }
    this.history.push(this.current);
    this.current=Object.freeze(next);
    return true;
  }
  roster(formations:readonly Formation[]){
    return this.members.filter(id=>this.current[id]).map(id=>formations.find(f=>f.formationId===id)!);
  }
}
