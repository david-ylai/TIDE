import type {Formation,Kind} from "./contracts";
import type {FieldId,Layout} from "./field";

// Playtest only. Columns encode deployment depth, characters run north to south.
const troops:Record<string,Kind>={s:"swordsman",d:"shield",p:"spearman",a:"archer",c:"cavalry"};
function stage(no:number,name:string,map:FieldId,count:number,lines:string[],gold:number,iron:number){
  const army:Formation[]=[],positions:Record<string,string>={};
  lines.forEach((line,depth)=>Array.from(line).forEach((code,row)=>{
    if(code==="-")return;
    const kind=troops[code.toLowerCase()];
    if(!kind||row>=10)throw Error("Invalid campaign formation");
    const formationId="red-"+no+"-"+army.length;
    army.push({armyId:"red",formationId,kind,soldierCount:count,quality:code===code.toUpperCase()?2:1});
    positions[formationId]="R"+String(row+1).padStart(2,"0")+"-0"+(depth+1);
  }));
  return {no,name,map,army,positions:positions as Layout,gold,iron};
}
export type Stage=ReturnType<typeof stage>;
export const stages=[
  stage(1,"草原前哨","M01",10,["--ssddss--","----p-----"],600,60),
  stage(2,"麥田小徑","M02",11,["-spsddps--","---a--a---"],650,80),
  stage(3,"疾風草甸","M01",12,["c-ssddss-c","----aa----"],700,100),
  stage(4,"丘陵隘口","M03",13,["-ssDddDss-","---ppaa---"],750,150),
  stage(5,"金穗村","M02",14,["csddssddsc","----aa----"],850,200),
  stage(6,"長矛坡","M03",15,["-sDddddDs-","--ppaaap--"],900,250),
  stage(7,"北境牧場","M01",16,["CsspsspssC","---aAAa---"],950,300),
  stage(8,"豐收原野","M02",17,["csdDssDdsc","--pAaaAp--"],1000,350),
  stage(9,"雙峰嶺","M03",18,["cSsDDDDsSc","--ppaaap--","----aa----"],1100,400),
  stage(10,"王國決戰","M01",20,["CsSDddDSsC","--PaAaPp--"],1200,500),
];
export const saveKey="idlearmy.v4.3.grassland.trial.v1";
export const current=(cleared:readonly string[])=>Math.min(stages.length,cleared.length+1);
