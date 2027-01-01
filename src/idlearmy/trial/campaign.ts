import type {Formation,Kind} from "./contracts";
import type {FieldId,Layout} from "./field";

// Playtest only. Columns encode deployment depth, characters run north to south.
const troops:Record<string,Kind>={s:"swordsman",d:"shield",p:"spearman",a:"archer",c:"cavalry"};
function stage(no:number,name:string,map:FieldId,count:number,lines:string[],gold:number,iron:number){
  const army:Formation[]=[],positions:Record<string,string>={};
  lines.forEach((line,depth)=>Array.from(line).forEach((code,row)=>{
    if(code==="-")return;
    const kind=troops[code.toLowerCase()];
    if(!kind||row>=12)throw Error("Invalid campaign formation");
    const formationId="red-"+no+"-"+army.length;
    army.push({armyId:"red",formationId,kind,soldierCount:count,quality:code===code.toUpperCase()?2:1});
    positions[formationId]="R"+String(row+1).padStart(2,"0")+"-0"+(depth+1);
  }));
  return {no,name,map,army,positions:positions as Layout,gold,iron};
}
export type Stage=ReturnType<typeof stage>;
export const stages=[
  stage(1,"晨風原","M01",10,["--ssddss--","----p-----"],600,60),
  stage(2,"金穗農田","M02",11,["-spsddps--","---a--a---"],650,80),
  stage(3,"青石丘","M03",12,["c-ssddss-c","----aa----"],700,100),
  stage(4,"林間小徑","M04",13,["-ssDddDss-","---ppaa---"],750,150),
  stage(5,"風車村","M09",14,["csddssddsc","----aa----"],850,200),
  stage(6,"柳溪石橋","M05",15,["-sDddddDs-","--ppaaap--"],900,250),
  stage(7,"北坡哨所","M07",16,["CsspsspssC","---aAAa---"],950,300),
  stage(8,"小型山谷渡河","M08",17,["csdDssDdsc","--pAaaAp--"],1000,350),
  stage(9,"南北雙橋","M06",18,["cSsDDDDsSc","-appaaapa-"],1100,400),
  stage(10,"小型城堡","M10",20,["CsSDddDSsC","--PaAaPp--"],1200,500),
  stage(11,"三岔彎谷","M08",16,["cSsDddDsSc", "--paAAap--"],1150,200),
  stage(12,"木柵村","M09",16,["cSsDddDsSc", "--paAAap--"],1205,212),
  stage(13,"南坡高地","M07",17,["cSsDddDsSc", "--paAAap--"],1260,224),
  stage(14,"大型山谷渡河","M08",17,["cSsDddDsSc", "--paAAap--"],1315,236),
  stage(15,"平原城池","M12",18,["CSsDDDDsSC", "-PpaAAapP-"],1370,248),
  stage(16,"三橋爭奪","M06",18,["CSsDDDDsSC", "-PpaAAapP-"],1425,260),
  stage(17,"大型要塞","M10",19,["CSsDDDDsSC", "-PpaAAapP-"],1480,272),
  stage(18,"雙重城塞","M11",19,["-CSdDDdSC-", "---PAAP---"],1535,284),
  stage(19,"長谷隘口","M08",20,["-CSdDDdSC-", "---PAAP---"],1590,296),
  stage(20,"大型城塞都市","M13",20,["-CSdDDdSC-", "---PAAP---"],1645,308),
];
export const saveKey="idlearmy.v4.3.grassland.trial.v1";
export const current=(cleared:readonly string[])=>Math.min(stages.length,cleared.length+1);
