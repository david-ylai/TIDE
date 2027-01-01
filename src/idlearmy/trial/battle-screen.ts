import type { TrialIcon } from "./screen";
import type { BattleView } from "../../battle-core/domain";
import { FixedStepClock } from "../../battle-core/clock";
import type { CreateSandboxRenderer } from "../sandbox/renderer-port";
import type { TrialController } from "./controller";
import { appearance, plain } from "./plain";
import { prototypeWorld } from "../data/prototype-terrain";

// Live facades preserve per-soldier identity. Rotate the entire plain, not the sprites.
export function landscape(view:BattleView):BattleView {
  const width=view.setup.world?.height??plain.bounds.width;
  const toMap=({x,y}:{x:number;y:number})=>({x:width-y,y:x});
  const units=view.store.units.map(u=>{
    const visual=appearance(u,0);
    return new Proxy(u,{get(target,key){
      if(key==="x")return width-target.y;
      if(key==="y")return target.x;
      if(key==="heading")return target.heading+Math.PI/2;
      if(key==="visualTier")return visual.quality;
      return Reflect.get(target,key,target);
    }});
  });
  return {
    projection:view.projection,sessionId:view.sessionId,
    get time(){return view.time},get tick(){return view.tick},
    setup:{...view.setup,world:{...prototypeWorld,...plain.bounds,width}},
    get events(){return view.events.map(e=>({...e,position:toMap(e.position)}))},
    store:{units,get alive(){return view.store.alive}},
    combat:{
      get impacts(){return view.combat.impacts.map(p=>({...p,...toMap(p),originX:width-p.originY,originY:p.originX}))},
      get events(){return view.combat.events.map(e=>({...e,...toMap(e),position:toMap(e.position)}))},
    },
  };
}

export function battleScreen(root:HTMLElement,game:TrialController,create:CreateSandboxRenderer,back:()=>void,drawIcon:TrialIcon){
  root.innerHTML='<section class="tc-field"><header><button id="back">返回軍團</button><strong></strong><button id="pause">暫停</button><select aria-label="播放速度"><option>1</option><option>2</option><option>4</option></select>×</header><canvas></canvas></section>';
  const canvas=root.querySelector("canvas")!;
  canvas.dataset.rules=game.rulesVersion;
  const renderer=create(canvas);
  const view=landscape(game.battlefield!);
  const pause=root.querySelector<HTMLButtonElement>("#pause")!;
  const status=root.querySelector("strong")!,speed=root.querySelector("select")!;
  const clock=new FixedStepClock(game.hz);
  let frame=0,last=performance.now(),paused=false;
  speed.onchange=()=>{clock.speed=speed.value==="4"?4:speed.value==="2"?2:1};
  const controls=document.createElement("aside");
  root.querySelector("section")!.append(controls);
  for(const [label,icon,factor] of [["放大","ZoomIn",1.25],["縮小","ZoomOut",.8],["自動取景","Scan",0]] as const){
    const button=document.createElement("button");
    button.title=label;
    button.setAttribute("aria-label",label);
    button.innerHTML=drawIcon(icon);
    button.onclick=()=>factor?renderer.zoomCamera?.(factor):renderer.resetCamera();
    controls.append(button);
  }
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{
    if(canvas.hasPointerCapture(e.pointerId))renderer.panCamera?.(e.movementX,e.movementY);
  };
  renderer.draw(view,undefined,1/game.hz);
  // V3 reserves a large vertical HUD margin. Reclaim it on short landscape screens.
  if(canvas.clientHeight<480&&canvas.clientWidth>canvas.clientHeight)renderer.zoomCamera?.(1.8);
  pause.onclick=()=>{paused=!paused;pause.textContent=paused?"繼續":"暫停"};
  function draw(now:number){
    if(!paused)clock.advance((now-last)/1000,()=>{game.step();return !game.result});
    last=now;
    renderer.draw(view,undefined,1/game.hz);
    const end=game.result;
    status.textContent=(end?(end.winnerArmyId==="blue"?"勝利":end.winnerArmyId==="red"?"戰敗":"平手"):"平原")+
      " · "+view.time.toFixed(1)+"s · "+view.store.alive.join(" : ");
    if(!end)frame=requestAnimationFrame(draw);
    else pause.disabled=true;
  }
  frame=requestAnimationFrame(draw);
  const dispose=()=>{cancelAnimationFrame(frame);renderer.dispose?.()};
  root.querySelector<HTMLButtonElement>("#back")!.onclick=()=>{dispose();back()};
  return dispose;
}
