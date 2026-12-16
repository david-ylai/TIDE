import type { FormationQuality } from "../progression";
import type { Point, Soldier } from "../../battle-core/domain";
import type { GameplayEvent } from "../../battle-core/events";

export const kinds = ["swordsman","shield","spearman","archer","cavalry"] as const;
export type Kind = typeof kinds[number];
export type Formation = Readonly<{armyId:string; formationId:string; kind:Kind; quality:FormationQuality; soldierCount:number}>;
export interface Manifest {contractVersion:"0.1"; line:"art"|"map"|"ui"; id:string; version:string; entry:string; missing:string[]}
export interface Appearance {
  kind:Kind; quality:FormationQuality; role:"soldier"|"officer"; side:"left"|"right";
  animationState:Soldier["state"]; facing:number; assetKey:string; lod:number;
}
export interface VisualAsset {
  format:"glb"|"atlas"; file:string; portrait?:string; scale:number; feet:[number,number];
  clips:Record<string,string>; atlas?:string; upAxis?:string; forwardAxis?:string;
}
export interface Cell {
  cellId:string; side:Appearance["side"]; row:number; depth:number; frontCenter:Point; enabled:boolean;
}
type Area = [number,number][];
export interface TrialMap {
  mapId:string; mapVersion:string; bounds:{width:number;height:number}; cells:Cell[];
  blockedAreas:Area[]; walkableAreas:Area[]; elevation:{area:Area;height:number}[];
  ramps:{entry:Point;exit:Point;area:Area}[]; visualAssetKey:string;
}
export type FormationKey = Pick<Formation,"armyId"|"formationId">;
export type ReportRow = FormationKey & {battleId:string; damageDealt:number; damageTaken:number;
  kills:number; casualties:number; survivedSeconds:number; engagedSeconds:number};
export type EventSink = (battleId:string,event:GameplayEvent,source?:FormationKey,target?:FormationKey)=>void;
export type FutureAction = {requestId:string} & (
  | {type:"deployFormation";formationId:string;mapId:string;mapVersion:string;cellId:string}
  | {type:"swapFormation";formationId:string;otherId:string}
  | {type:"withdrawFormation";formationId:string}
  | {type:"retryBattle"|"claimFirstClearReward";battleId:string});
