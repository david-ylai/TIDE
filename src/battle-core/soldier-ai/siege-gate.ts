import { soldierTickRate } from "./ai-config";

const thresholds={small:5,normal:10,large:20};
export type GateFacts={
  tick:number;
  // Only the map adapter can identify a completed climb and a legal breach.
  landed:number;
  remainingClimbers:number;
  passableBreach:boolean;
  gateDestroyed:boolean;
  otherBreachPossible:boolean;
  // Explicit scenario policies for decisions not fixed in M-21.
  emptyWallCounts:boolean;
  recheckLandedDuringDelay:boolean;
};
type Reason="climb"|"destroyed"|"sortie";

// One instance per battle. The map owns collision, movement and damage.
export class SiegeGate {
  private readonly initial:Set<number>;
  private readonly killed=new Set<number>();
  private readonly threshold:number;
  private opening?:number;
  private preparing?:number;
  private reason?:Reason;
  constructor(size:keyof typeof thresholds,wallIds:readonly number[]){
    this.threshold=thresholds[size];
    this.initial=new Set(wallIds);
  }
  recordAttackerKill(victimId:number){
    if(this.initial.has(victimId))this.killed.add(victimId);
  }
  update(f:GateFacts){
    const quota=this.initial.size ? this.killed.size*5>=this.initial.size*3 : f.emptyWallCounts;
    if(!this.reason){
      if(f.gateDestroyed)this.reason="destroyed";
      else{
        if(quota && f.landed>=this.threshold)this.opening??=f.tick;
        else if(f.recheckLandedDuringDelay)this.opening=undefined;
        if(this.opening!==undefined && f.tick-this.opening>=soldierTickRate)this.reason="climb";
        if(this.opening===undefined && !f.passableBreach && !f.otherBreachPossible &&
            f.remainingClimbers<this.threshold){
          this.preparing??=f.tick;
          if(f.tick-this.preparing>=2*soldierTickRate)this.reason="sortie";
        }else this.preparing=undefined;
      }
    }
    const sortie=this.reason==="sortie";
    return {open:!!this.reason,reason:this.reason,releaseCavalry:!!this.reason || f.passableBreach,
      preparingSortie:!this.reason && this.preparing!==undefined,sortie,
      wallKills:this.killed.size,required:this.threshold};
  }
  defenderOrder(kind:"infantry"|"spearman"|"archer"|"cavalry",inRange:boolean){
    if(this.reason!=="sortie")return "normal";
    return kind==="archer" ? inRange?"support":"follow" : "advance";
  }
}
