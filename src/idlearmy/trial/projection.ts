import type {Point} from "../../battle-core/domain";
import type {Field} from "./field";
export const tilt=Math.sin(35*Math.PI/180);
export class Camera {
  zoom=1;
  x=0;y=0;
  width=0;height=0;
  constructor(readonly map:Field){}
  get scale(){return this.zoom*Math.min(this.width/this.map.bounds.width,(this.height-116)/(this.map.bounds.height*tilt))}
  project(p:Point){
    const {bounds,sample}=this.map;
    return {x:this.width/2+this.x+(p.x-bounds.width/2)*this.scale,
      y:this.height/2-22+this.y+((p.y-bounds.height/2)*tilt-sample(p.x,p.y))*this.scale};
  }
  cellAt(p:Point){
    return this.map.cells.find(c=>{
      const q=this.project(c.frontCenter);
      return Math.abs(q.x-p.x)<42*this.scale&&Math.abs(q.y-p.y)<40*tilt*this.scale;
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

// Explicit development surfaces. No units or deployment marks in the ground pass.
export function ground(map:Field){
  const canvas=document.createElement("canvas");
  canvas.width=map.bounds.width;canvas.height=Math.round(map.bounds.height*tilt);
  const ctx=canvas.getContext("2d")!;
  const {width:w,height:h}=canvas;
  ctx.fillStyle=map.mapId==="M02"?"#a6a653":"#85a85a";ctx.fillRect(0,0,w,h);
  if(map.mapId==="M02"){
    for(let y=0;y<h;y+=138)for(let x=0;x<w;x+=225){
      ctx.fillStyle=["#c2ae58","#aeb65b","#d4bb67","#98a659"][(x/225+y/138)%4];
      ctx.fillRect(x,y,218,132);
      ctx.fillStyle="#79592821";
      for(let i=3;i<215;i+=6)ctx.fillRect(x+i,y,2,132);
    }
  }
  if(map.mapId==="M03"){
    for(let y=0;y<map.bounds.height;y+=2)for(let x=0;x<w;x+=2){
      const z=map.sample(x,y);
      const light=map.sample(x+1,y+3)-z;
      ctx.fillStyle="hsl(89 35% "+(50+z*.38+light*17)+"%)";
      ctx.fillRect(x,y*tilt-z,2,3);
    }
  }
  let seed=512;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=0;i<9000;i++){
    ctx.fillStyle=i%2?"#fbffbb33":"#29533024";
    ctx.fillRect(random()*w,random()*h,random()*6+1,1.6);
  }
  return canvas;
}
