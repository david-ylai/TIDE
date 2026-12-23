import type { Soldier } from "../domain";

// Resolve only mutual, due charges. Never mutate store order or pre-apply
// damage. Combat still checks control, pikes and reach at each actual turn.
export class ChargePriority {
  private next?:number;

  order(units:readonly Soldier[],time:number,tick:number,get:(id:number)=>Soldier|undefined,
    eligible:(a:Soldier,b:Soldier)=>boolean):readonly Soldier[]{
    const due=(u:Soldier)=>u.kind==="cavalry" && u.hp>0 && u.attackAt>=0 && u.attackAt<=time &&
      !u.coastingStep && !u.followThrough && !u.recharge && time>=(u.castUntil??0);
    const pairs:{a:Soldier;b:Soldier}[]=[];
    for(const a of units){
      if(a.team!==0 || !due(a))continue;
      const b=get(a.attackTarget);
      if(b && b.team===1 && due(b) && b.attackTarget===a.id && eligible(a,b) && eligible(b,a))
        pairs.push({a,b});
    }
    if(!pairs.length)return units;
    pairs.sort((p,q)=>(p.a.x+p.b.x)-(q.a.x+q.b.x) || (p.a.y+p.b.y)-(q.a.y+q.b.y));
    const first=new Map<Soldier,boolean>();
    this.next??=tick%2;
    for(const {a,b} of pairs){
      first.set(a,this.next===0);
      first.set(b,this.next===1);
      this.next=1-this.next;
    }
    // Exchange only the two participants' slots, even for interleaved armies.
    const seen=new Set<Soldier>();
    return units.map(u=>{
      const early=first.get(u);
      if(early===undefined)return u;
      const other=get(u.attackTarget)!;
      seen.add(u);
      return early===!seen.has(other)?u:other;
    });
  }
}
