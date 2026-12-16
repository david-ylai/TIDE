import "./journey.css";
import {FixedStepClock} from "../../battle-core/clock";
import type {CreateSandboxRenderer} from "../sandbox/renderer-port";
import {landscape} from "./battle-screen";
import type {TrialController} from "./controller";
import type {Cell} from "./contracts";
import {field,titles,automatic,type Edit,type FieldId} from "./field";
import {challenge,defaults} from "./plain";
import {Camera,ground} from "./projection";
import {Board} from "./field-draw";
import {gestures} from "./gestures";
import {overview,details} from "./results";
import {label,verdict} from "./report";

let seq=0;
const requestId=()=>"field-"+ ++seq;

export function expedition(root:HTMLElement,g:TrialController,create:CreateSandboxRenderer,back:()=>void){
  let dispose=()=>{};
  const cameras=new Map<FieldId,Camera>();
  function choose(){
    dispose();
    root.innerHTML=`<main class="de de-choose"><header><button id="army">返回軍團</button>
      <b>選擇戰場</b><small>整合驗證場 · 非 V0.9 原圖</small>
      ${g.recent.length?'<button id="recent">最近戰報</button>':""}</header><section></section></main>`;
    root.querySelector<HTMLButtonElement>("#army")!.onclick=back;
    const recent=root.querySelector<HTMLButtonElement>("#recent");
    if(recent)recent.onclick=()=>details(root,g.recent,()=>{});
    for(const id of Object.keys(titles) as FieldId[]){
      const button=document.createElement("button");
      button.dataset.map=id;
      button.append(ground(field(id)),id+" · "+titles[id]);
      button.onclick=()=>open(id);
      root.querySelector("section")!.append(button);
    }
  }
  function open(id:FieldId){
    const map=field(id),cam=cameras.get(id)??new Camera(map);
    cameras.set(id,cam);
    const state=g.view;
    const own=state.active.map(k=>state.formations.find(f=>f.formationId===k)!);
    const red=defaults("red"),enemies=automatic(map,red.map(f=>f.formationId),"right");
    // Only the preview officers are read; this preview is never stepped.
    const portraits=new Map(landscape(challenge(own).view).store.units.filter(u=>u.leader).map(u=>[u.formationId!,u]));
    root.innerHTML='<main class="de de-board"><canvas></canvas><div class="de-ui"></div></main>';
    const host=root.querySelector("main")!,canvas=root.querySelector("canvas")!,ui=root.querySelector<HTMLElement>(".de-ui")!;
    const renderer=create(canvas);
    const board=new Board(canvas,cam,renderer);
    let selected:string|undefined,hover:Cell|undefined;
    let layout=g.placements(id);
    const at=(cell:Cell)=>cell.side==="left"?own.find(f=>layout[f.formationId]===cell.cellId):
      red.find(f=>enemies[f.formationId]===cell.cellId);
    const button=(name:string)=>ui.querySelector<HTMLButtonElement>("#"+name)!;
    let phase:"plan"|"intro"|"live"|"end"="plan";
    let frame=0,release=()=>{};
    dispose=()=>{cancelAnimationFrame(frame);release();renderer.dispose?.()};
    function listen(){
      release();
      release=gestures(host,canvas,cam,{
        occupant:c=>phase==="plan"&&c?.side==="left"?at(c)?.formationId:undefined,
        preview:c=>{hover=c},
        select:k=>{selected=k;mark()},
        drop:(src,c)=>{
          if(phase!=="plan"||!c)return;
          const f=at(c);
          if(c.side==="right"){
            if(!src&&f)notice("敵軍 · "+label[f.kind]+" T"+f.quality+" · "+f.soldierCount+" 人");
            return;
          }
          const from=src??selected;
          if(!from||from===f?.formationId){
            selected=f?.formationId;mark();return;
          }
          if(f&&!layout[from]){notice("請先撤回該格方陣或選擇空格");return}
          edit(f?{type:"swapFormation",formationId:from,otherId:f.formationId}:
            {type:"deployFormation",formationId:from,cellId:c.cellId});
        }
      });
    }
    function notice(message:string){ui.querySelector("output")!.textContent=message}
    function edit(action:Edit){
      const reply=g.dispatch({type:"fieldEdit",requestId:requestId(),mapId:id,edit:action});
      if(!reply.accepted){notice(reply.reason!);return}
      layout=g.placements(id);selected=undefined;mark();
    }
    function mark(){
      ui.querySelectorAll<HTMLButtonElement>("[data-unit]").forEach(b=>{
        const key=b.dataset.unit!;
        b.dataset.cell=layout[key]??"";
        b.setAttribute("aria-pressed",String(selected===key));
        b.classList.toggle("de-active",!!layout[key]);
      });
      button("withdraw").disabled=!selected||!layout[selected];
      const count=Object.keys(layout).length;
      button("fight").disabled=!count;
      notice(selected?"已選 "+label[own.find(f=>f.formationId===selected)!.kind]:"已部署 "+count+" / "+own.length);
    }
    function plan(){
      phase="plan";selected=undefined;hover=undefined;
      ui.innerHTML=`<header><button id="maps">戰場</button><b>${titles[id]}</b>
        <button id="withdraw">撤回</button><button id="undo">復原</button><button id="restorePlan">上次配置</button>
        <button id="clearPlan">清空</button><button id="fight" class="gold">開戰</button></header>
        <output></output><div class="de-rail">${own.map((f,i)=>`<button data-unit="${f.formationId}"><small>${i+1} · T${f.quality}</small><strong>${label[f.kind]} ${f.soldierCount}</strong></button>`).join("")}</div>`;
      button("maps").onclick=choose;
      button("withdraw").onclick=()=>selected&&edit({type:"withdrawFormation",formationId:selected});
      button("undo").onclick=()=>edit({type:"undo"});
      button("restorePlan").onclick=()=>edit({type:"restore"});
      button("clearPlan").onclick=()=>{if(confirm("確定清空本戰場的部署？"))edit({type:"clear",confirmed:true})};
      button("fight").onclick=()=>begin();
      mark();listen();
      const paint=()=>{
        if(phase!=="plan")return;
        board.deployment(at,portraits,selected,hover);
        frame=requestAnimationFrame(paint);
      };
      paint();
    }
    function begin(retry?:string){
      const answer=g.dispatch(retry?{type:"retryBattle",battleId:retry,requestId:requestId()}:
        {type:"fight",mapId:id,requestId:requestId()});
      if(!answer.accepted){notice(answer.reason!);return}
      cancelAnimationFrame(frame);
      phase="intro";listen();
      const view=landscape(g.battlefield!),clock=new FixedStepClock(g.hz);
      canvas.dataset.rules=g.rulesVersion;
      canvas.dataset.session=view.sessionId;
      let paused=false,last=0;
      const began=performance.now();
      ui.innerHTML=`<div class="de-call">開戰</div><header><button id="skip">跳過</button></header>`;
      function start(){
        if(phase!=="intro")return;
        phase="live";last=performance.now();
        ui.innerHTML=`<header><b>${titles[id]}</b><strong></strong><button id="pause">暫停</button><button id="speed">1×</button></header>`;
        button("pause").onclick=()=>{paused=!paused;button("pause").textContent=paused?"繼續":"暫停"};
        button("speed").onclick=()=>{clock.cycleSpeed();button("speed").textContent=clock.speed+"×"};
      }
      button("skip").onclick=start;
      function draw(now:number){
        const t=Math.min(1,Math.max(0,(now-began)/1150));
        if(phase==="intro"&&t===1)start();
        if(phase==="live"){
          if(!paused)clock.advance(Math.max(0,now-last)/1000,()=>{g.step();return !g.result});
          last=now;
          ui.querySelector("strong")!.textContent=view.time.toFixed(1)+"s · "+view.store.alive.join(" : ");
        }
        board.fight(view,phase==="intro"?t:1);
        if(g.result){finish();return}
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    }
    function finish(){
      phase="end";release();
      const r=g.recent[0],title=verdict(r.result),win=title==="勝利";
      ui.innerHTML=`<section class="de-end ${win?"winner":""}"><button id="skipEnd">跳過演出</button>
        <h1>${title}</h1>${overview(r)}
        <nav><button id="report">詳細戰報</button><button id="adjust" class="${win?"":"gold"}">調整布陣</button>
        <button id="retry" class="${win?"gold":""}">再次挑戰</button></nav><output></output></section>`;
      button("skipEnd").onclick=()=>{ui.getAnimations({subtree:true}).forEach(a=>a.finish());button("skipEnd").hidden=true};
      button("report").onclick=()=>details(host,g.recent,()=>{});
      button("adjust").onclick=()=>{g.dispatch({type:"returnArmy",requestId:requestId()});plan()};
      button("retry").onclick=()=>begin(r.battleId);
    }
    plan();
  }
  choose();
  return ()=>{dispose();if(g.battlefield)g.dispatch({type:"returnArmy",requestId:requestId()})};
}
