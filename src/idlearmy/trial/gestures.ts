import type {Point} from "../../battle-core/domain";
import type {Camera} from "./projection";
import type {Cell} from "./contracts";
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const center=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});

export function gestures(surface:HTMLElement,canvas:HTMLCanvasElement,camera:Camera,handlers:{
  occupant:(cell?:Cell)=>string|undefined;
  select:(id:string)=>void;
  preview:(cell?:Cell)=>void;
  drop:(id:string|undefined,cell?:Cell)=>void;
}){
  const points=new Map<number,Point>();
  const abort=new AbortController(),options={signal:abort.signal};
  const point=(e:MouseEvent)=>{
    const rect=canvas.getBoundingClientRect();
    return {x:e.clientX-rect.left,y:e.clientY-rect.top};
  };
  let start:Point,source:string|undefined,rail:HTMLElement|null,scroll=0;
  let mode:"tap"|"browse"|"drag"|"pan"|"cancel"="cancel";
  const cancel=()=>{mode="cancel";handlers.preview()};
  surface.addEventListener("pointerdown",e=>{
    const target=e.target as HTMLElement;
    if(e.button!==0)return;
    const card=target.closest<HTMLElement>("[data-unit]");
    if(!points.size&&target!==canvas&&!card)return;
    surface.setPointerCapture(e.pointerId);
    const p=point(e);
    points.set(e.pointerId,p);
    if(points.size>1){cancel();return}
    start=p;mode="tap";
    rail=card?.parentElement??null;
    scroll=rail?.scrollLeft??0;
    source=card?.dataset.unit??handlers.occupant(camera.cellAt(p));
  },options);
  surface.addEventListener("pointermove",e=>{
    const last=points.get(e.pointerId);
    if(!last)return;
    const p=point(e);
    points.set(e.pointerId,p);
    if(points.size>1){
      const other=Array.from(points).find(([id])=>id!==e.pointerId)![1];
      if(points.size===2)camera.move(center(other,last),center(other,p),distance(other,p)/Math.max(1,distance(other,last)));
      return;
    }
    if(mode==="cancel")return;
    if(mode==="tap"&&distance(start,p)>7){
      if(rail){
        if(Math.abs(p.x-start.x)>Math.abs(p.y-start.y))mode="browse";
        else if(start.y-p.y>=18)mode="drag";
      }else mode=source?"drag":"pan";
      if(mode==="drag")handlers.select(source!);
    }
    if(mode==="browse"&&rail)rail.scrollLeft=scroll+start.x-p.x;
    if(mode==="drag")handlers.preview(camera.cellAt(p));
    if(mode==="pan")camera.move(last,p,1);
  },options);
  function end(e:PointerEvent){
    if(!points.delete(e.pointerId))return;
    if(e.type==="pointerup"&&!points.size){
      const p=point(e),cell=camera.cellAt(p);
      if(mode==="tap"&&distance(start,p)<=7){
        if(rail&&source)handlers.select(source);
        else handlers.drop(undefined,camera.planning?camera.badgeAt(p)??cell:cell);
      }
      if(mode==="drag"&&p.x>=0&&p.x<camera.width&&p.y>0&&p.y<camera.height)handlers.drop(source,cell);
    }
    cancel();
  }
  surface.addEventListener("pointerup",end,options);
  surface.addEventListener("pointercancel",end,options);
  surface.addEventListener("lostpointercapture",end,options);
  canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    const p=point(e);camera.move(p,p,Math.exp(-e.deltaY*.0015));
  },{...options,passive:false});
  return ()=>{
    abort.abort();
    for(const id of points.keys())if(surface.hasPointerCapture(id))surface.releasePointerCapture(id);
    points.clear();
  };
}
