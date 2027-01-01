import {trialSprites} from "./t1-art";
import "./journey.css";
import {FixedStepClock} from "../../battle-core/clock";
import type {CreateSandboxRenderer} from "../sandbox/renderer-port";
import {landscape} from "./battle-screen";
import type {TrialController} from "./controller";
import {kinds,type Cell,type Kind} from "./contracts";
import {field,titles,automatic,type Edit,type FieldId} from "./field";
import type {MemorySlot} from "./deployment-memory";
import {defaults} from "./plain";
import {Camera,ground} from "./projection";
import {Board} from "./field-draw";
import {gestures} from "./gestures";
import * as art from "virtual:trial-ui";
import {label} from "./report";
import {stages} from "./campaign";

let seq=0;
const requestId=()=>"field-"+ ++seq;

export function expedition(root:HTMLElement,g:TrialController,create:CreateSandboxRenderer,back:()=>void,world?:()=>void){
  let dispose=()=>{};
  const cameras=new Map<FieldId,Camera>();
  function choose(){
    dispose();
    if(world){world();return}
    root.innerHTML=`<main class="de de-choose"><header><button id="army">返回軍團</button>
      <b>選擇戰場</b><small>Trial20</small>
      </header><section></section></main>`;
    root.querySelector<HTMLButtonElement>("#army")!.onclick=back;
    for(const id of Object.keys(titles) as FieldId[]){
      const button=document.createElement("button");
      button.dataset.map=id;
      button.append(ground(field(id)),id+" · "+titles[id]);
      button.onclick=()=>open(id);
      root.querySelector("section")!.append(button);
    }
  }
  function open(id:FieldId){
    const map=field(id,g.stage?.no),cam=g.stage?new Camera(map):cameras.get(id)??new Camera(map);
    cameras.set(id,cam);
    const state=g.view;
    const own=state.active.map(k=>state.formations.find(f=>f.formationId===k)!);
    const stage=g.stage;
    const red=stage?.army??defaults("red"),enemies=stage?.positions??automatic(map,red.map(f=>f.formationId),"right");
    document.body.dataset.view="deploy";
    root.innerHTML=art.shell+`<style>
    #frame #map,#tokens{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
    #tokens{pointer-events:none;overflow:visible}
    #tokens .tier-mark{display:none}
    #dialog .r01-actions:has([data-act=world]){grid-template-columns:repeat(3,1fr) 1.28fr}
    #dialog .r01-footnote{color:#ffe3a3;font-size:13px}
    #dock{touch-action:none}
    body[data-view=deploy] #roster:not(.expanded)>:not(.rail-bottom){display:none}
    body[data-view=deploy] #roster:not(.expanded){background:transparent;box-shadow:none;border:0;height:auto;pointer-events:none;position:absolute;inset:auto 0 0;width:100%}
    body[data-view=deploy] #roster:not(.expanded) .rail-bottom{display:flex;justify-content:space-between;width:100%;background:none;padding:5px 12px;border:0;flex-direction:row!important;grid-column:1/-1;align-items:center}
    #roster .rail-bottom button{pointer-events:auto}
    body[data-view=deploy] #roster:not(.expanded){display:block!important;padding:0;max-height:54px}
    body[data-view=deploy] #roster:not(.expanded) .rail-bottom button{width:auto!important;min-width:100px;flex:none!important;height:39px;position:static}
    #reserve-toggle{color:#ffecbd;background:#392719;border:2px ridge #ebbd68;border-radius:6px;padding:8px 14px}
    #roster:not(.expanded) .rail-meta,#roster:not(.expanded) .battle-count{display:none}
    body[data-view=deploy] #confirm{background:linear-gradient(#bb4322,#721a0f);color:#ffe3a1;border:2px ridge #efc473}

    body[data-view=deploy] #panel4{width:min(340px,49vw);overflow:auto;touch-action:pan-y}
    #dialog.r01-screen{background:transparent}
    .runtime{position:absolute;top:5px;left:50%;transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:8px;background:#211d17db;color:white}
    .runtime:empty{display:none}
    body[data-battle=active] #roster,body[data-battle=active] .battle-top,body[data-battle=active] .battle-hud,body[data-battle=active] #status{display:none!important}
    </style><div class="runtime"></div>`;
    const host=root,canvas=root.querySelector<HTMLCanvasElement>("#map")!,ui=root.querySelector<HTMLElement>(".runtime")!;
    const el=(id:string)=>host.querySelector<HTMLElement>("#"+id)!;
    const renderer=create(canvas);
    const sprites=trialSprites();
    const board=new Board(canvas,cam,renderer);
    let selected:string|undefined,hover:Cell|undefined,inspect:string|undefined;
    let dockFilter:Kind|"all"="all";
    let layout=g.placements(id);
    const at=(cell:Cell)=>cell.side==="left"?own.find(f=>layout[f.formationId]===cell.cellId):
      red.find(f=>enemies[f.formationId]===cell.cellId);
    const button=(name:string)=>host.querySelector<HTMLButtonElement>("#"+name)!;
    let phase:"plan"|"intro"|"live"|"end"="plan";
    let frame=0,release=()=>{};
    let entrance:Animation|undefined;
    const skipEntrance=()=>{entrance?.cancel();entrance=undefined};
    canvas.addEventListener("pointerdown",skipEntrance);
    canvas.addEventListener("wheel",skipEntrance);
    dispose=()=>{cancelAnimationFrame(frame);release();renderer.dispose?.();art.cleanup();delete document.body.dataset.view;delete document.body.dataset.battle};
    function listen(){
      release();
      release=gestures(host,canvas,cam,{
        occupant:c=>phase==="plan"&&c?.side==="left"?at(c)?.formationId:undefined,
        preview:c=>{hover=c},
        select:k=>{skipEntrance();inspect=undefined;el("enemy-inspector").hidden=true;selected=k;mark()},
        drop:(src,c)=>{
          if(phase!=="plan")return;
          if(!c){inspect=undefined;el("enemy-inspector").hidden=true;return}
          const f=at(c);
          if(c.side==="right"){
            if(!src&&f){
              selected=undefined;mark();inspect=c.cellId;
            }
            if(!src&&f)art.enemy({...f,n:f.soldierCount,tier:f.quality,rank:c.depth},c.row);if(!src&&f)notice("敵軍 · "+label[f.kind]+" T"+f.quality+" · "+f.soldierCount+" 人");
            return;
          }
          inspect=undefined;el("enemy-inspector").hidden=true;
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
    function notice(message:string){host.querySelector("#status")!.textContent=message}
    function edit(action:Edit){
      skipEntrance();const reply=g.dispatch({type:"fieldEdit",requestId:requestId(),mapId:id,edit:action});
      if(!reply.accepted){notice(reply.reason!);return}
      layout=g.placements(id);selected=undefined;mark();notice(g.saveWarning||"已更新布陣");
    }
    const panel=el("panel4");
    panel.insertAdjacentHTML("beforeend",`<section id="memoryTools" aria-label="布陣配置">
      <div class="cap4"><strong>常用配置</strong><small>全關卡共用</small></div>
      <p id="memoryStatus" role="status"></p>
      <button id="autoMemory" class="gold">自動布陣</button>
      <div id="memorySlots"></div>
      <details id="batchTools"><summary>士官篩選與整批移動</summary>
        <label>兵種 <select id="dockFilter"><option value="all">全部</option>${kinds.map(k=>`<option value="${k}">${label[k]}</option>`).join("")}</select></label>
        <label>移動範圍 <select id="batchScope"><option value="all">全部出戰</option><option value="filter">篩選兵種</option></select></label>
        <div class="memory-arrows">${(["up","left","down","right"] as const).map((d,i)=>`<button data-shift="${d}" aria-label="整批移動 ${["上","左","下","右"][i]}">${["↑","←","↓","→"][i]}</button>`).join("")}</div>
      </details>
      <button id="memoryDone">完成</button>
    </section>`);
    type Operation="save"|"load"|"default"|"auto";
    function memory(operation:Operation,slot?:MemorySlot){
      if(phase!=="plan")return;
      const status=g.memoryStatus(id),saved=slot!==undefined?status.slots[slot]:null;
      if(operation==="save"&&saved&&!window.confirm("覆存配置 "+(Number(slot)+1)+"？"))return;
      const reply=g.dispatch({type:"deploymentMemory",requestId:requestId(),mapId:id,operation,slot,overwrite:operation==="save"&&!!saved});
      if(!reply.accepted){notice(reply.reason!);return}
      layout=g.placements(id);selected=undefined;mark();
      const skipped=operation==="load"?saved?.skipped:operation==="default"?status.last?.skipped:0;
      notice(g.saveWarning||(operation==="save"?"已儲存配置 "+(Number(slot)+1):"已套用布陣"+(skipped?" · "+skipped+" 陣留待部署":"")+"，可復原"));
    }
    function memoryPanel(){
      const m=g.memoryStatus(id);
      el("memoryStatus").textContent=g.saveWarning||(!stage?"配置僅供本機驗證":m.last?.skipped?`已沿用合法位置 · ${m.last.skipped} 陣留待部署`:"自動記憶中 · 每次調整即儲存");
      button("restorePlan").disabled=!m.last;
      el("memorySlots").innerHTML=m.slots.map((slot,i)=>`<div class="memory-slot"><span><strong>配置 ${i+1}</strong><small>${slot?slot.count+"/"+slot.total+" 陣"+(slot.skipped?" · "+slot.skipped+" 待部署":""):"尚未儲存"}</small></span><button data-load-memory="${i}" ${!slot||!slot.count?"disabled":""}>套用</button><button data-save-memory="${i}" ${Object.keys(layout).length?"":"disabled"}>${slot?"覆存":"儲存"}</button></div>`).join("");
      panel.querySelectorAll<HTMLButtonElement>("[data-load-memory]").forEach(b=>b.onclick=()=>memory("load",Number(b.dataset.loadMemory) as MemorySlot));
      panel.querySelectorAll<HTMLButtonElement>("[data-save-memory]").forEach(b=>b.onclick=()=>memory("save",Number(b.dataset.saveMemory) as MemorySlot));
    }
    button("autoMemory").onclick=()=>memory("auto");
    button("memoryDone").onclick=()=>{panel.hidden=true};
    panel.querySelector<HTMLSelectElement>("#dockFilter")!.onchange=e=>{
      dockFilter=(e.target as HTMLSelectElement).value as Kind|"all";selected=undefined;mark();dock.scrollLeft=0;art.syncDockNav();
    };
    panel.querySelectorAll<HTMLButtonElement>("[data-shift]").forEach(b=>b.onclick=()=>{
      const scope=panel.querySelector<HTMLSelectElement>("#batchScope")!.value;
      const ids=own.filter(f=>layout[f.formationId]&&(scope==="all"||dockFilter==="all"||f.kind===dockFilter)).map(f=>f.formationId);
      edit({type:"moveBatch",ids,direction:b.dataset.shift as "left"|"right"|"up"|"down"});
    });
    const dock=el("dock");
    const reserve=document.createElement("button");
    reserve.id="reserve-toggle";
    reserve.onclick=()=>{
      el("roster").classList.toggle("expanded");
      mark();
    };
    el("roster").querySelector(".rail-bottom")!.prepend(reserve);

    const model=(f:typeof own[number],i:number)=>({id:i+1,kind:f.kind,tier:f.quality,n:f.soldierCount});
    const cards=own.map(model);
    function mark(){
      art.state.selected=own.findIndex(f=>f.formationId===selected)+1;
      const placed=own.filter(f=>layout[f.formationId]);
      art.state.placements.plain=Object.fromEntries(own.flatMap((f,i)=>layout[f.formationId]?[[layout[f.formationId],i+1]]:[]));
      const x=dock.scrollLeft;
      const shown=cards.filter(f=>dockFilter==="all"||f.kind===dockFilter);
      dock.innerHTML=shown.map(f=>art.officerCard(f)).join("");
      Array.from(dock.children).forEach((node,i)=>{
        const b=node as HTMLElement;
        b.dataset.unit=own[shown[i].id-1].formationId;b.dataset.cell=layout[b.dataset.unit]??"";
      });
      dock.scrollLeft=x;art.syncDockNav();
      el("roster-count").textContent=own.length+"/12 方陣";
      el("blue4").textContent=String(placed.reduce((n,f)=>n+f.soldierCount,0));
      el("deployed-stat").textContent=placed.length+"/12 陣 · "+placed.reduce((n,f)=>n+f.soldierCount,0)+" 兵";
      reserve.textContent=el("roster").classList.contains("expanded")?"收起":"預備隊 "+(own.length-placed.length);
      el("reserve-stat").textContent="留守 "+(own.length-placed.length)+" 陣";
      el("selected-short").textContent=selected?label[own.find(f=>f.formationId===selected)!.kind]:"";
      button("confirm").disabled=!placed.length;
      button("withdraw-selected").disabled=!selected||!layout[selected];
      lastPaint="";memoryPanel();
    }

    let lastPaint="";
    function plan(){
      cam.planning=true;inspect=undefined;phase="plan";selected=undefined;hover=undefined;ui.innerHTML="";
      delete document.body.dataset.battle;
      document.body.dataset.view="deploy";
      el("map-title").textContent=stage?stage.no+" · "+stage.name:titles[id];
      if(stage)el("maps").textContent="世界地圖";
      el("blue4").textContent=String(own.reduce((n,f)=>n+f.soldierCount,0));
      el("red4").textContent=String(red.reduce((n,f)=>n+f.soldierCount,0));
      button("tools4").onclick=()=>{el("panel4").hidden=!el("panel4").hidden};
      button("maps").onclick=choose;
      button("manage-selected").onclick=()=>{dispose();back()};
      host.querySelector<HTMLButtonElement>('[data-act="viewArmy"]')!.onclick=button("manage-selected").onclick;
      host.querySelector<HTMLButtonElement>('[data-act="recruit"]')!.onclick=button("manage-selected").onclick;
      button("withdraw-selected").onclick=()=>{if(selected)edit({type:"withdrawFormation",formationId:selected});el("panel4").hidden=true};
      button("undo-deployment").disabled=false;
      button("undo-deployment").onclick=()=>edit({type:"undo"});
      button("restorePlan").textContent="套用預設";
      button("restorePlan").onclick=()=>memory("default");
      button("clear-deployment").onclick=()=>{if(confirm("確定清空本戰場的部署？"))edit({type:"clear",confirmed:true});el("panel4").hidden=true};
      button("confirm").textContent="出征";
      button("confirm").onclick=()=>begin();
      button("mute6").onclick=()=>art.sound();
      art.syncSound6();
      dock.onscroll=art.syncDockNav;
      button("tray-prev").onclick=()=>art.scrollDock(-1);
      button("tray-next").onclick=()=>art.scrollDock(1);
      button("history-button").disabled=!g.recent.length;
      button("history-button").onclick=()=>show(true);
      el("enemy-inspector").onclick=e=>{if((e.target as HTMLElement).closest("[data-act=closeEnemy]")){inspect=undefined;el("enemy-inspector").hidden=true}};
      mark();listen();
      let showcase=!!stage&&!!Object.keys(layout).length&&cam.zoom===1&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
      const remembered=g.memoryStatus(id).last;if(remembered?.skipped)notice("已沿用 "+remembered.count+" 陣，"+remembered.skipped+" 陣留待部署");
      const paint=()=>{
        if(phase!=="plan")return;
        const key=[sprites.loaded,canvas.clientWidth,canvas.clientHeight,cam.zoom,cam.x,cam.y,selected,hover?.cellId,inspect,board.ready].join();
        if(lastPaint!==key){
          lastPaint=key;art.syncDockNav();
          board.deployment(at,selected,hover,inspect);
          if(showcase&&sprites.loaded&&board.ready){
            showcase=false;
            entrance=canvas.animate([{transform:"translateX(22%) scale(1.85)"},{transform:"none"}],
              {duration:1500,easing:"cubic-bezier(.52,.02,.21,1)"});
          }
        }
        frame=requestAnimationFrame(paint);
      };
      paint();
    }
    function begin(retry?:string){
      const answer=g.dispatch(retry?{type:"retryBattle",battleId:retry,requestId:requestId()}:
        {type:"fight",mapId:id,requestId:requestId()});
      if(!answer.accepted){notice(answer.reason!);return}
      cancelAnimationFrame(frame);
      skipEntrance();cam.planning=false;cam.badges.length=0;phase="intro";listen();art.cleanup();art.primeVictory();document.body.dataset.battle="active";el("panel4").hidden=true;el("tokens").innerHTML="";el("enemy-inspector").hidden=true;
      const view=landscape(g.battlefield!),clock=new FixedStepClock(g.hz);
      canvas.dataset.rules=g.rulesVersion;
      canvas.dataset.session=view.sessionId;
      let paused=false,last=0;
      const began=performance.now();
      const final=stage?.no===stages.length;
      const intro={setup:{stageType:final?"final":"normal"},duration6:final?2350:800};
      art.start6(intro);
      function start(){
        if(phase!=="intro")return;
        phase="live";last=performance.now();
        art.clear6(intro);
        ui.innerHTML='<strong></strong><button id="pause">暫停</button><button id="speed">1×</button>';
        button("pause").onclick=()=>{paused=!paused;button("pause").textContent=paused?"繼續":"暫停"};
        button("speed").onclick=()=>{clock.cycleSpeed();button("speed").textContent=clock.speed+"×"};
      }
      host.querySelector<HTMLButtonElement>('[data-act="skip6"]')!.onclick=start;
      function draw(now:number){
        const t=Math.min(1,Math.max(0,(now-began)/intro.duration6));
        if(phase==="intro"){art.frame6(intro,t);if(t===1)start()}
        if(phase==="live"){
          if(!paused)clock.advance(Math.max(0,now-last)/1000,()=>{g.step();return !g.result});
          last=now;
          ui.querySelector("strong")!.textContent=view.time.toFixed(1)+"s · "+view.store.alive.join(" : ");
        }
        board.fight(view,phase==="intro"?t:1,1/g.hz);
        if(g.result){finish();return}
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    }
    function finish(){
      phase="end";release();
      ui.innerHTML="";
      show(false);
    }
    function show(history:boolean){
      el("panel4").hidden=true;
      const data=g.recent.slice().reverse().map((r,i)=>{
        const team=(side:string)=>r.rows.filter(f=>f.armyId===side).map((f,j)=>({
          id:j+1,kind:f.kind,tier:f.quality,n:f.total-1,officerAlive:f.officer,
          soldierLosses:f.dead-Number(!f.officer),kills:f.kills,damageDealt:f.dealt,damageTaken:f.taken,alive:f.alive
        }));
        const player=team("blue"),enemy=team("red");
        const totals=(rows:typeof player)=>({formations:rows.length,initial:rows.reduce((n,f)=>n+f.n+1,0),
          officers:rows.filter(f=>f.officerAlive).length,...Object.fromEntries((["damageDealt","kills","damageTaken","alive"] as const).map(k=>[k,rows.reduce((n,f)=>n+f[k],0)]))});
        return {id:i+1,setup:{map:r.stageNo||r.mapId,player},result:{player,enemy,totals:{player:totals(player),enemy:totals(enemy)},
          outcome:{...r.result,winnerArmyId:r.result.winnerArmyId==="blue"?"player":"enemy"}}};
      });
      art.report(data,stage?Object.fromEntries(stages.map(s=>[s.no,{name:s.no+" · "+s.name}])):Object.fromEntries(Object.entries(titles).map(([k,name])=>[k,{name}])));
      const settlement=()=>{
        const actions=host.querySelector(".r01-actions");
        if(!world||!actions||history||actions.querySelector("[data-act=world]"))return;
        const r=g.recent[0];
        actions.querySelector(".r01-primary")?.classList.remove("r01-primary");
        actions.insertAdjacentHTML("beforeend",'<button class="r01-primary" data-act="world">返回世界地圖</button>');
        const note=host.querySelector<HTMLElement>(".r01-footnote")!;
        note.textContent=(r.stageNo===stages.length&&r.gold?"試玩完成 · ":"")+(r.gold?"首勝獎勵":"本場獲得")+"　金幣 +"+r.gold+"　鐵礦 +"+r.iron+"　"+g.saveWarning;
      };
      settlement();
      if(history){art.navigate("reportTab",{tab:"history"});release()}
      el("overlay").onclick=e=>{
        const b=(e.target as HTMLElement).closest<HTMLElement>("[data-act]");
        const a=b?.dataset.act;if(!a)return;
        if(a==="world"){g.dispatch({type:"returnArmy",requestId:requestId()});choose();return}
        if(a==="backDeployment"||history&&["retryExample","backSettlement"].includes(a)){
          art.cleanup();
          if(history){listen();return}
          g.dispatch({type:"returnArmy",requestId:requestId()});plan();
        }else if(a==="retryExample")begin(g.recent[0].battleId);
        else {art.navigate(a,b?.dataset);settlement()}
      };
    }
    plan();
  }
  if(g.stage)open(g.stage.map);else choose();
  return ()=>{dispose();if(g.battlefield)g.dispatch({type:"returnArmy",requestId:requestId()})};
}
