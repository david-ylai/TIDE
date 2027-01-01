import type {TrialMap,Formation} from "./contracts";
import {plain} from "./plain";

export const titles={M01:"開闊草原",M02:"農田平原",M03:"丘陵",M04:"森林",M05:"石橋",M06:"多橋",M07:"高地",M08:"山谷",M09:"村落",M10:"城堡",M11:"雙重城塞",M12:"平原城池",M13:"城塞都市"};
export type FieldId=keyof typeof titles;
export type Layout=Readonly<Record<string,string>>;
export type Field=TrialMap & {mapId:FieldId;sample:(x:number,y:number)=>number};

import terrain from "./terrain81.json";
import m1 from "./original/M01.json";
import m2 from "./original/M02.json";
import m3 from "./original/M03.json";
export function field(mapId:FieldId,stageNo?:number):Field{
  if(!Object.hasOwn(titles,mapId))throw Error("Unknown field");
  if(stageNo!==undefined||!(mapId==="M01"||mapId==="M02"||mapId==="M03")){
    const no=stageNo??terrain.findIndex(t=>t.map===mapId)+1;
    const level=terrain[no-1];
    if(level?.map!==mapId)throw Error("Mismatched stage terrain");
    // Split M13 defenders across both courtyards to avoid a column stuck behind the keep.
    const defenderX=(depth:number)=>mapId==="M13"?(depth===1?885:1810):level.width-180+84*(depth-1);
    const cells=plain.cells.map(c=>({...c,frontCenter:{
      x:c.side==="left"?425-84*(c.depth-1):defenderX(c.depth),
      y:480+(c.row-6.5)*78
    }}));
    for(const c of cells)if(c.side==="right"&&c.depth>2)c.enabled=false;
    return {...plain,cells,mapId,mapVersion:"Trial20-0.81",bounds:{width:level.width,height:960},
      visualAssetKey:"grassland/"+no,blockedAreas:level.blocks.map(([x,y,u,v])=>[[x,y],[u,y],[u,v],[x,v]]),
      sample:()=>0};
  }
  const {bounds,hills}={M01:m1,M02:m2,M03:m3}[mapId];
  const sx=plain.bounds.width/(bounds.maxX-bounds.minX),sz=plain.bounds.height/(bounds.maxZ-bounds.minZ);
  // 84 leaves 84 at depth five: four mounted pitches + radius + terrain margin.
  const cells=plain.cells.map(c=>({...c,frontCenter:{...c.frontCenter,
    x:plain.bounds.width/2+(c.side==="left"?-1:1)*(140+84*(c.depth-1))}}));
  return {...plain,cells,mapId,mapVersion:"0.9-L",visualAssetKey:"original/"+mapId,
    elevation:hills.map(h=>{
      const x=(h.x-bounds.minX)*sx,y=(h.z-bounds.minZ)*sz,w=h.platformWidth*sx/2,d=h.platformDepth*sz/2;
      return {area:[[x-w,y-d],[x+w,y-d],[x+w,y+d],[x-w,y+d]],height:h.height*sz};
    }),
    sample(x,y){
      let z=0;
      for(const h of hills){
        const u=Math.abs(x/sx+bounds.minX-h.x)/h.width,v=Math.abs(y/sz+bounds.minZ-h.z)/h.depth;
        const t=Math.max(0,1-Math.hypot(Math.max(0,(u-.22)/.28),Math.max(0,(v-.25)/.25)));
        z=Math.max(z,h.height*sz*Math.cos(35*Math.PI/180)*t*t*(3-2*t));
      }
      return z;
    }};
}

export function automatic(map:TrialMap,ids:readonly string[],side:"left"|"right",existing:Layout={}){
  const slots=map.cells.filter(c=>c.side===side&&c.enabled).sort((a,b)=>a.depth-b.depth||
    Math.abs(a.row-6.5)-Math.abs(b.row-6.5)||a.row-b.row);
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
 | {type:"moveBatch";direction:"left"|"right"|"up"|"down";ids:readonly string[]}
 | {type:"undo"|"restore"};
export class DeploymentPlan {
  private history:Layout[]=[];
  private saved:Layout={};
  private members:string[]=[];
  private current:Layout={};
  get layout(){return this.current}
  constructor(readonly map:Field){}
  sync(ids:readonly string[],fill=true){
    const added=ids.filter(id=>!this.members.includes(id));
    if(!added.length&&ids.length===this.members.length)return;
    const keep=(a:Layout)=>Object.fromEntries(Object.entries(a).filter(([id])=>ids.includes(id)));
    this.current=fill?automatic(this.map,added,"left",keep(this.current)):Object.freeze(keep(this.current));
    this.saved=this.members.length?(fill?automatic(this.map,added,"left",keep(this.saved)):Object.freeze(keep(this.saved))):this.current;
    this.members=[...ids];
    this.history=[];
  }
  save(){this.saved=this.current}
  snapshot(){return {layout:this.current,saved:this.saved}}
  load(data:{layout:Layout;saved:Layout}){
    for(const layout of [data.layout,data.saved]){
      const cells=Object.values(layout);
      if(Object.keys(layout).some(id=>!this.members.includes(id))||new Set(cells).size!==cells.length||
        cells.some(id=>!this.map.cells.some(c=>c.enabled&&c.side==="left"&&c.cellId===id)))throw Error("Invalid saved deployment");
    }
    this.current=Object.freeze({...data.layout});
    this.saved=Object.freeze({...data.saved});
  }
  replace(layout:Layout):boolean{
    const cells=Object.values(layout);
    if(Object.keys(layout).some(id=>!this.members.includes(id))||new Set(cells).size!==cells.length||
      cells.some(id=>!this.map.cells.some(c=>c.enabled&&c.side==="left"&&c.cellId===id)))return false;
    this.history.push(this.current);this.current=Object.freeze({...layout});return true;
  }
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
      case "moveBatch":{
        const ids=[...new Set(a.ids)],delta={left:[0,1],right:[0,-1],up:[-1,0],down:[1,0]}[a.direction];
        if(!ids.length||!delta||ids.some(id=>!next[id]||!this.members.includes(id)))return false;
        const positions=ids.map(id=>[id,this.map.cells.find(c=>c.cellId===next[id])] as const);
        for(const id of ids)delete next[id];
        for(const [id,cell] of positions){
          if(!cell)return false;
          const target=this.map.cells.find(c=>c.enabled&&c.side==="left"&&c.row===cell.row+delta[0]&&c.depth===cell.depth+delta[1]);
          if(!target||Object.values(next).includes(target.cellId))return false;
          next[id]=target.cellId;
        }
        break;
      }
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
