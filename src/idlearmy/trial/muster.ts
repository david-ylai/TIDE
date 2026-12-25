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
  const outer=new Map<string,number>();
  for(const {c,f} of groups){
    totals[c.side==="left"?0:1]+=f.soldierCount;
    const key=c.side+c.row;
    outer.set(key,Math.max(outer.get(key)??0,c.depth));
  }
  for(const group of groups.sort((a,b)=>a.y-b.y)){
    const {c,f,x,y}=group,enemy=c.side==="right",dir=enemy?-1:1;
    const focus=f.formationId===selected||c.cellId===inspect;
    const side=enemy?"#8d3028":"#184a79";
    const trim=["","#ce9760","#e4e9ef","#ffce63","#f7dd92"][f.quality];
    ctx.save();ctx.translate(x,y);
    if(focus){
      ctx.beginPath();ctx.ellipse(0,1,w*.51,h*.49,0,0,Math.PI*2);
      ctx.fillStyle="#ffcf532d";ctx.fill();ctx.strokeStyle="#ffec9b";ctx.lineWidth=2;ctx.stroke();
    }
    const lanes=Math.ceil(f.soldierCount/5),ranks=5;
    const size=Math.min(h*(lanes===2?.56:.47),w/(ranks+1)*1.08);
    const draw=(px:number,py:number,leader:boolean)=>{
      ctx.save();ctx.translate(px,py);
      ctx.fillStyle="#20160860";ctx.beginPath();ctx.ellipse(0,1,size*.33,size*.105,0,0,Math.PI*2);ctx.fill();
      if(!sprites.parade(ctx,f.kind,leader,enemy,size*(leader?1.25:1))){
        ctx.fillStyle=leader?"#fff4d2":side;ctx.fillRect(-size*.18,-size*.52,size*.36,size*.55);
      }
      ctx.restore();
    };
    for(let lane=0;lane<lanes;lane++){
      for(let rank=ranks-1;rank>=0;rank--){
        if(rank*lanes+lane>=f.soldierCount)continue;
        draw(dir*(w*.22-rank*w*.68/Math.max(2,ranks-1)),(lane-(lanes-1)/2)*h*.49/(lanes-1)+size*.29,false);
      }
    }
    draw(dir*w*.397,size*.27,true);
    if(outer.get(c.side+c.row)===c.depth&&(enemy||!selected)){
      if(c.row===3||c.row===8){
        ctx.fillStyle="#65482e";ctx.fillRect(-dir*w*.37,-h*.85,1.5,h*.68);
        ctx.fillStyle=side;ctx.strokeStyle="#f2d28d";ctx.lineWidth=.8;
        ctx.beginPath();ctx.moveTo(-dir*w*.37,-h*.85);ctx.lineTo(-dir*w*.60,-h*.8);
        ctx.lineTo(-dir*w*.55,-h*.64);ctx.lineTo(-dir*w*.6,-h*.49);ctx.lineTo(-dir*w*.37,-h*.54);ctx.closePath();ctx.fill();ctx.stroke();
      }
      const text=label[f.kind]+" T"+f.quality+" · "+f.soldierCount;
      const font=Math.min(16,Math.max(10,h*.41));
      ctx.font="bold "+font+"px system-ui";
      const width=ctx.measureText(text).width+12;
      const bx=enemy?w*.52:-w*.52-width;
      if(x+bx>=1&&x+bx+width<=cam.width-1){
        cam.badges.push({x:x+bx,y:y-font*.77,w:width,h:font*1.54,cell:c});
        ctx.fillStyle=enemy?"#521f1bdc":"#0d2b46df";
        ctx.beginPath();ctx.roundRect(bx,-font*.77,width,font*1.54,3);ctx.fill();
        ctx.fillStyle=trim;ctx.fillRect(bx+(enemy?0:width-3),-font*.70,3,font*1.4);
        ctx.fillStyle="#fff5dd";ctx.textBaseline="middle";ctx.textAlign="center";
        ctx.fillText(text,bx+width/2,0);
      }
    }
    ctx.restore();
  }
  if(hover?.side==="left"&&selected){
    const f=groups.find(g=>g.f.formationId===selected)?.f;
    if(f){
      const p=cam.project(hover.frontCenter);
      ctx.save();ctx.globalAlpha=.75;
      for(let i=0;i<f.soldierCount;i++){
        ctx.save();ctx.translate(p.x+w*(.2-Math.floor(i/5)*.19),p.y+h*((i%5-2)*.15+.16));
        sprites.parade(ctx,f.kind,false,false,h*.6);ctx.restore();
      }
      ctx.restore();
    }
  }
  ctx.canvas.dataset.ranks=totals.join(":");
}
