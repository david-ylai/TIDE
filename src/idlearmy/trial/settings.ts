import type { Formation, Kind } from "./contracts";

export const formalCapacity = { owned:60, active:40, worldOne:25, worldTwo:40 } as const;
export const trial = {
  version:"v43-army-1", rulesVersion:"v4-army-quality-playtest-1",
  owned:18, active:12, minimum:10, maximum:{1:20,2:20,3:20,4:25},
  initial:{gold:10000,iron:1200}, feePercent:5,
  prices:{swordsman:[600,60],shield:[600,60],spearman:[600,60],archer:[600,60],cavalry:[900,90]},
  promotion:{1:100,2:200},
  factors:{
    1:{hp:1,damage:1,armor:1,frequency:1,speed:1},
    2:{hp:1.25,damage:1.2,armor:1.2,frequency:1.03,speed:1},
    3:{hp:1.55,damage:1.5,armor:1.5,frequency:1.06,speed:1},
  },
} as const;

export function cost(kind:Kind,count:number) {
  const [price,unit]=trial.prices[kind];
  return price+(count-trial.minimum)*unit;
}
export function conversion(f:Formation,kind:Kind) {
  const before=cost(f.kind,f.soldierCount);
  const fee=Math.ceil(before*trial.feePercent/100);
  return {fee,charge:cost(kind,f.soldierCount)-before+fee};
}
