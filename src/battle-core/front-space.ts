import type { Point,Soldier,Team } from "./domain";
import type { SpatialIndex } from "./spatial-index";

type Bodies=ReturnType<SpatialIndex["localBodies"]>;
type Claim={point:Point;radius:number};

// One read-only planning pass, before soldiers move. Only boolean clearance
// checks use these tiles. Never use tile order to pick a target.
export class FrontSpace {
  private readonly tiles=new Map<number,Map<number,Bodies>>();
  constructor(private readonly index:SpatialIndex){}

  localBodies(x:number,y:number,r:number){
    if(r>48)return this.index.localBodies(x,y,r);
    const half=r<=12?8:r<=24?16:32;
    const cx=Math.floor(x/(2*half))*2*half+half;
    const cy=Math.floor(y/(2*half))*2*half+half;
    // Centers at each scale are odd multiples of half, so scales are disjoint.
    let column=this.tiles.get(cx);
    if(!column)this.tiles.set(cx,column=new Map());
    let items=column.get(cy);
    if(!items){
      items=this.index.localBodies(cx,cy,half*2.5+1e-6);
      column.set(cy,items);
    }
    return items;
  }

  // Clearance is existential. Read the tile once for both teams and stop
  // at the first obstruction. Keep the original snapshot rectangle.
  someBody(x:number,y:number,r:number,test:(u:Soldier)=>boolean){
    const left=x-r,right=x+r,top=y-r,bottom=y+r;
    for(const item of this.localBodies(x,y,r)){
      if(item.maxX>=left && item.minX<=right && item.maxY>=top && item.minY<=bottom &&
         test(item.unit))return true;
    }
    return false;
  }

  nearby(x:number,y:number,r:number,team:Team){
    const result:Soldier[]=[];
    const left=x-r,right=x+r,top=y-r,bottom=y+r;
    for(const item of this.localBodies(x,y,r)){
      if(item.unit.team===team && item.maxX>=left && item.minX<=right &&
        item.maxY>=top && item.minY<=bottom)result.push(item.unit);
    }
    return result;
  }
}

// Created inside one engage() call. During this call claims only append.
// A new formation, a different wing or a new tick gets its own candidates.
export class WindowClaims {
  private readonly checks=new Map<Point,{radius:number;count:number;blocked:boolean}>();
  constructor(private readonly claims:readonly Claim[],private readonly soft:number){}
  blocked(point:Point,radius:number){
    let state=this.checks.get(point);
    if(!state || state.radius!==radius){
      state={radius,count:0,blocked:false};
      this.checks.set(point,state);
    }
    if(state.blocked)return true;
    for(let i=state.count;i<this.claims.length;i++){
      const c=this.claims[i],limit=(c.radius+radius)*this.soft+.3;
      const dx=c.point.x-point.x,dy=c.point.y-point.y;
      if(Math.abs(dx)<limit && Math.abs(dy)<limit && Math.hypot(dx,dy)<limit){
        state.blocked=true;
        return true;
      }
    }
    state.count=this.claims.length;
    return false;
  }
}
