import type {Point} from "../../battle-core/domain";
import type {Field} from "./field";
export const tilt=Math.sin(35*Math.PI/180);
export class Camera {
  planning=false;
  readonly badges:{x:number;y:number;w:number;h:number;cell:Field["cells"][number]}[]=[];
  badgeAt(p:Point){
    return this.badges.find(b=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h)?.cell;
  }
  get pitch(){return 84*this.scale}
  zoom=1;
  x=0;y=0;
  width=0;height=0;
  constructor(readonly map:Field){}
  get scale(){return this.zoom*Math.min(this.width/this.map.bounds.width,(this.height-66)/(this.map.bounds.height*tilt))}
  project(p:Point){
    const {bounds,sample}=this.map;
    const dx=p.x-bounds.width/2;
    const offset=this.planning&&this.map.mapVersion!=="Trial20-0.81"&&Math.abs(dx)>=140?
      Math.sign(dx)*(this.width*.109*this.zoom+(Math.abs(dx)-140)*this.pitch/84):dx*this.scale;
    return {x:this.width/2+this.x+offset,
      y:this.height/2-22+this.y+((p.y-bounds.height/2)*tilt-sample(p.x,p.y))*this.scale};
  }
  cellAt(p:Point){
    return this.map.cells.find(c=>{
      if(!c.enabled)return false;
      const q=this.project(c.frontCenter);
      return Math.abs(q.x-p.x)<this.pitch/2&&Math.abs(q.y-p.y)<39*tilt*this.scale;
    });
  }
  move(from:Point,to:Point,factor:number){
    const old=this.zoom;
    this.zoom=Math.max(.8,Math.min(4,this.zoom*factor));
    const anchor=(v:number,a:number,b:number,c:number)=>b-c-(a-c-v)*this.zoom/old;
    this.x=anchor(this.x,from.x,to.x,this.width/2);
    this.y=anchor(this.y,from.y,to.y,this.height/2-22);
    const limit=(n:number,k:number)=>Math.min(k,Math.max(-k,n));
    this.x=limit(this.x,this.map.bounds.width*this.scale*.55);
    this.y=limit(this.y,this.map.bounds.height*this.scale*tilt*.55);
  }
}

const art=import.meta.glob<string>("./{original,grassland}/*.webp",{eager:true,import:"default",query:"?url"});
export function ground(map:Field){
  const image=new Image();
  image.src=art["./"+map.visualAssetKey+".webp"];
  return image;
}
