import type {Cell,Formation} from "./contracts";
import type {Camera} from "./projection";
import {label} from "./report";
import {trialSprites} from "./t1-art";

export function muster(ctx:CanvasRenderingContext2D,cam:Camera,at:(c:Cell)=>Formation|undefined,
  selected?:string,hover?:Cell,inspect?:string){
  const sprites=trialSprites(),w=cam.pitch,h=80*.573576*cam.scale;
  const groups=cam.map.cells.flatMap(c=>{
    const f=at(c);
    return f?[{c,f,...cam.project(c.frontCenter)}]:[];
  });
  cam.badges.length=0;
  const totals=[0,0];
  for(const {c,f} of groups)totals[c.side==="left"?0:1]+=f.soldierCount;
  for(const group of groups.sort((a,b)=>a.y-b.y)){
    const {c,f,x,y}=group,enemy=c.side==="right";
    const focus=f.formationId===selected||c.cellId===inspect;
    const side=enemy?"#8d3028":"#184a79";
    const trim=["","#ce9760","#e4e9ef","#ffce63","#f7dd92"][f.quality];
    ctx.save();ctx.translate(x,y);
    if(focus){
      ctx.beginPath();ctx.ellipse(0,1,w*.51,h*.49,0,0,Math.PI*2);
      ctx.fillStyle="#ffcf532d";ctx.fill();ctx.strokeStyle="#ffec9b";ctx.lineWidth=2;ctx.stroke();
    }
    const size=Math.min(w*1.05,h*1.16);
    ctx.fillStyle="#27180755";ctx.beginPath();ctx.ellipse(0,h*.25,w*.38,h*.16,0,0,Math.PI*2);ctx.fill();
    ctx.save();ctx.translate(0,h*.38);
    if(!sprites.parade(ctx,f.kind,true,enemy,size)){
      ctx.fillStyle=side;ctx.fillRect(-size*.18,-size*.52,size*.36,size*.55);
    }
    ctx.restore();
    if(focus){
      const text=label[f.kind]+" T"+f.quality+" · "+f.soldierCount;
      ctx.font="bold 12px system-ui";
      const width=ctx.measureText(text).width+12;
      const bx=enemy?-width-w*.6:w*.6;
      ctx.fillStyle=side;ctx.fillRect(bx,-10,width,20);ctx.fillStyle=trim;
      ctx.textBaseline="middle";ctx.fillText(text,bx+6,0);
    }
    ctx.restore();
  }
  if(hover?.side==="left"&&selected){
    const f=groups.find(g=>g.f.formationId===selected)?.f;
    if(f){
      const p=cam.project(hover.frontCenter);
      ctx.save();ctx.globalAlpha=.75;ctx.translate(p.x,p.y+h*.34);
      sprites.parade(ctx,f.kind,true,false,Math.min(w*1.05,h*1.16));ctx.restore();
    }
  }
  ctx.canvas.dataset.ranks=totals.join(":");
}
