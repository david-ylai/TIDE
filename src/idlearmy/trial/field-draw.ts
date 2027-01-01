import {trialSprites} from "./t1-art";
import type {BattleView,BattleUnitView,Point} from "../../battle-core/domain";
import type {Cell,Formation} from "./contracts";
import type {SandboxRenderer} from "../sandbox/renderer-port";
import {Camera,ground,tilt} from "./projection";
import {muster} from "./muster";

export class Board {
  private readonly backdrop=document.createElement("canvas");
  private surface:HTMLImageElement;
  private ctx:CanvasRenderingContext2D;
  constructor(private canvas:HTMLCanvasElement,readonly cam:Camera,private renderer:SandboxRenderer){
    this.surface=ground(cam.map);
    canvas.dataset.terrain=cam.map.visualAssetKey;
    canvas.dataset.mapId=cam.map.mapId;
    canvas.dataset.mapVersion=cam.map.mapVersion;
    this.ctx=canvas.getContext("2d")!;
  }
  get ready(){return this.surface.naturalWidth>0}
  start(){
    const {canvas,cam,ctx}=this;
    const ratio=Math.min(devicePixelRatio,2);
    cam.width=canvas.clientWidth;cam.height=canvas.clientHeight;
    const w=Math.round(cam.width*ratio),h=Math.round(cam.height*ratio);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle="#495831";ctx.fillRect(0,0,cam.width,cam.height);
    if(!this.surface.naturalWidth)return;
    const {width,height}=cam.map.bounds;
    const center=cam.project({x:width/2,y:height/2});
    const margin=cam.map.mapVersion==="Trial20-0.81"?1:20/14;
    const sw=width*cam.scale*margin,sh=height*tilt*cam.scale*margin;
    const left=center.x-sw/2,top=center.y-sh/2;
    if(this.backdrop.width!==128){
      this.backdrop.width=128;this.backdrop.height=72;
      const backdrop=this.backdrop.getContext("2d")!;
      backdrop.filter="blur(5px) brightness(.68)";
      backdrop.drawImage(this.surface,-12,-8,152,88);
    }
    ctx.drawImage(this.backdrop,0,0,cam.width,cam.height);
    ctx.drawImage(this.surface,left,top,sw,sh);
  }
  private figure(unit:BattleUnitView,point:Point,size:number,time:number){
    const ctx=this.ctx;
    ctx.save();ctx.translate(point.x,point.y);
    const scale=size*(unit.leader?1.15/1.22:1);
    ctx.scale(scale,scale);ctx.translate(-unit.x,-unit.y);
    this.renderer.drawFigure!(ctx,unit,time);
    ctx.restore();
  }
  deployment(at:(c:Cell)=>Formation|undefined,selected?:string,hover?:Cell,inspect?:string){
    this.start();
    const {ctx,cam}=this;
    const w=cam.pitch*.98,h=78*tilt*cam.scale;
    for(const c of cam.map.cells){
      const p=cam.project(c.frontCenter),u=at(c),active=!!u&&u.formationId===selected;
      const target=c.cellId===hover?.cellId&&c.side==="left";
      if(selected&&c.side==="left"){
        ctx.fillStyle=target?"#f3c95cbe":active?"#184c78d9":u?(c.side==="left"?"#114770ad":"#812925b5"):selected?"#0e34533d":"#0e345318";
        ctx.fillRect(p.x-w/2,p.y-h/2,w,h);
        ctx.strokeStyle=active||target?"#ffe08e":"#ffffff55";
        ctx.strokeRect(p.x-w/2,p.y-h/2,w,h);
      }
    }
    muster(ctx,cam,at,selected,hover,inspect);
    if(hover&&selected&&hover.side==="left"){
      const p=cam.project(hover.frontCenter);
      ctx.fillStyle="#172c26";ctx.fillRect(p.x-23,p.y-h/2-23,46,22);
      ctx.fillStyle="white";ctx.textAlign="center";ctx.font="13px system-ui";
      ctx.fillText(at(hover)?"交換":"部署",p.x,p.y-h/2-7);
    }
  }
  fight(v:BattleView,opening:number,step:number){
    this.start();
    const {ctx,cam}=this;
    let count=0,rendered=0;
    const sprites=trialSprites();
    for(const u of v.store.units){
      if(u.hp<=0 && (u.visualTier!==1||u.deathAt<0||v.time-u.deathAt>=1.75))continue;
      if(u.hp>0)count++;
      const p=cam.project(u);
      ctx.globalAlpha=u.leader?1:.86+.14*opening;
      ctx.save();
      ctx.translate(p.x,p.y);
      ctx.scale(cam.scale,cam.scale);
      const drawn=sprites.draw(ctx,u,v.time,step);
      ctx.restore();
      if(drawn&&u.hp>0)rendered++;
      if(!drawn&&u.hp>0)this.figure(u,p,cam.scale,v.time);
    }
    ctx.globalAlpha=1;
    for(const arrow of v.combat.impacts){
      if(arrow.kind!=="arrow"||v.time<arrow.created)continue;
      const a=cam.project({x:arrow.originX,y:arrow.originY}),b=cam.project(arrow);
      const t=Math.min(1,(v.time-arrow.created)/Math.max(.001,arrow.at-arrow.created));
      const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t-20*cam.scale*Math.sin(Math.PI*t);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-(b.x-a.x)*.05,y-(b.y-a.y)*.05);
      ctx.strokeStyle="#fff4bd";ctx.stroke();
    }
    this.canvas.dataset.t1=String(rendered);
    this.canvas.dataset.tick=String(v.tick);
    this.canvas.dataset.live=String(v.store.alive[0]+v.store.alive[1]);
    this.canvas.dataset.drawn=String(count);
  }
}
