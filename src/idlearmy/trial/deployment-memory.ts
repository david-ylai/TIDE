import type {TrialMap} from "./contracts";
import type {Layout} from "./field";

export type MemorySlot=0|1|2;
export type FormationMemory={last:Layout|null;slots:[Layout|null,Layout|null,Layout|null]};
export const emptyMemory=():FormationMemory=>({last:null,slots:[null,null,null]});
export function validSlot(value:unknown):value is MemorySlot{return value===0||value===1||value===2}
export function layoutRecord(value:unknown):value is Layout{
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const entries=Object.entries(value);
  return entries.length<=12&&entries.every(([id,cell])=>/^(F\d+|blue-[a-z]+[12])$/.test(id)&&typeof cell==="string"&&/^L(?:0[1-9]|1[0-2])-0[1-5]$/.test(cell))&&new Set(entries.map(([,cell])=>cell)).size===entries.length;
}
export function readMemory(value:unknown):FormationMemory{
  if(!value||typeof value!=="object"||!("last" in value)||!("slots" in value))throw Error("Invalid formation memory");
  const {last,slots}=value;
  if(last!==null&&!layoutRecord(last)||!Array.isArray(slots)||slots.length!==3||slots.some(s=>s!==null&&!layoutRecord(s)))throw Error("Invalid formation memory");
  const copy=(p:Layout|null)=>p===null?null:Object.freeze({...p});
  return {last:copy(last as Layout|null),slots:[copy(slots[0]),copy(slots[1]),copy(slots[2])]};
}
export function recall(layout:Layout,map:TrialMap,active:readonly string[]){
  const cells=new Set(map.cells.filter(c=>c.enabled&&c.side==="left").map(c=>c.cellId)),used=new Set<string>();
  const next:Record<string,string>={};
  let skipped=0;
  for(const [id,cell] of Object.entries(layout)){
    if(!active.includes(id)||!cells.has(cell)||used.has(cell)){skipped++;continue}
    next[id]=cell;used.add(cell);
  }
  return {layout:Object.freeze(next),count:used.size,total:Object.keys(layout).length,skipped};
}
