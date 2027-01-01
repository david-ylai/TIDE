import "./trial.css";
import {expedition} from "./journey";
import { battleProgram } from "../battle/reproduction";
import { playtestRelease } from "../data/playtest-release";
import type { CreateSandboxRenderer } from "../sandbox/renderer-port";
import { kinds, type Kind } from "./contracts";
import { TrialController, type Action } from "./controller";
import { conversion, trial } from "./settings";
import { fieldRules } from "./plain";
import { battleScreen } from "./battle-screen";
import {kingdom} from "./kingdom";
import {armyManagementConcept as concept} from "../../data/unit-visuals";
import "./army-management.css";

const roles={shield:"防線與正面防禦",swordsman:"突破與近戰輸出",spearman:"支援與拒馬",archer:"後排遠程支援",cavalry:"兩翼與快速機動"};
const names={shield:"盾兵",swordsman:"劍士",spearman:"長槍兵",archer:"弓兵",cavalry:"騎兵"};
export type TrialIcon=(key:Kind|"Crown"|"Coins"|"Mountain"|"ZoomIn"|"ZoomOut"|"Scan")=>string;
let serial=0;
type Command=Action extends infer A ? A extends Action ? Omit<A,"requestId">:never:never;
const options=(list:readonly Kind[],label:(kind:Kind)=>string)=>list.map(k=>'<option value="'+k+'">'+names[k]+" · "+label(k)+'</option>').join("");
const delta=(n:number)=>n<0?"返還 "+(-n):"扣 "+n;

export function mountArmy(root:HTMLElement,create:CreateSandboxRenderer,icon:TrialIcon){
  const sandbox=new URLSearchParams(location.search).has("plain-test")&&import.meta.env.DEV;
  const game=new TrialController(sandbox?undefined:{
    getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)
  });
  function world(){
    stop=undefined;
    document.title="IDLEARMY · 草原王國";
    kingdom(root,game,icon,render,no=>{
      const reply=game.dispatch({type:"enterStage",no,requestId:"stage-"+ ++serial});
      if(!reply.accepted){root.querySelector("output")!.textContent=reply.reason!;return}
      stop=expedition(root,game,create,render,world);
    });
  }
  document.title="IDLEARMY · V4.3 軍團";
  let stop:(()=>void)|undefined;
  let filter:Kind|"all"="all";
  let advanced=false;
  const ready={portraits:false,officers:false};
  for(const key of ["portraits","officers"] as const){
    const img=new Image();
    img.onload=()=>{ready[key]=true;root.querySelector(".tc")?.classList.add("tc-"+key)};
    img.src=concept[key];
  }
  const pos=(kind:Kind,quality:number)=>`background-position:${concept.order.indexOf(kind)*25}% ${(quality-1)*50}%`;

  const send=(action:Command)=>{
    const result=game.dispatch({...action,requestId:"ui-"+ ++serial});
    if(!result.accepted){
      root.querySelector("output")!.textContent=result.reason!;
      return;
    }
    render();
  };
  function render(){
    if(game.battlefield){
      stop=battleScreen(root,game,create,()=>send({type:"returnArmy"}),icon);
      return;
    }
    const s=game.view,f=s.formations.find(x=>x.formationId===s.selected);
    const active=f&&s.active.includes(f.formationId);
    const room=f?trial.maximum[f.quality]-f.soldierCount:0;
    const price=f?trial.prices[f.kind][1]:0;
    const top=root.querySelector(".tc-list")?.scrollTop??0;
    const count=(kind:Kind|"all")=>s.formations.filter(u=>kind==="all"||u.kind===kind).length;
    const shown=[...s.formations].filter(u=>filter==="all"||u.kind===filter).sort((a,b)=>concept.order.indexOf(a.kind)-concept.order.indexOf(b.kind)||b.quality-a.quality);
    root.innerHTML=`<main class="tc tc-gallery ${ready.portraits?"tc-portraits":""} ${ready.officers?"tc-officers":""}" style="--camp:url('${concept.camp}');--portraits:url('${concept.portraits}');--officers:url('${concept.officers}')">
      <header><h1>軍團管理</h1><span class="tc-total">出戰 ${s.active.length}/${trial.active} · 持有 ${s.formations.length}/${trial.owned} · ${s.formations.reduce((n,u)=>n+u.soldierCount,0)} 兵</span>
        <b>${icon("Coins")} ${s.gold}</b><b>${icon("Mountain")} ${s.iron}</b>
        <button id="start" class="primary">${sandbox?"出征":"世界地圖 ›"}</button></header>
      <div class="tc-layout">
        <section class="tc-roster">
          <div class="tc-filters">${(["all",...concept.order] as const).map(k=>`<button data-filter="${k}" aria-pressed="${filter===k}">${k==="all"?"全部":names[k]} ${count(k)}</button>`).join("")}</div>
          <div class="tc-list">${shown.map(u=>`
            <button data-id="${u.formationId}" aria-pressed="${f?.formationId===u.formationId}"
                class="tc-officer tc-tier${u.quality}" aria-label="${names[u.kind]} T${u.quality} ${u.soldierCount} 名士兵 ${s.active.includes(u.formationId)?"出戰":"預備"}">
              <span class="tc-medal"><span class="tc-icon">${icon(u.kind)}</span><i class="tc-portrait" style="${pos(u.kind,u.quality)}"></i></span>
              <span class="tc-meta"><b>T${u.quality}</b>${icon(u.kind)}<strong>${u.soldierCount}</strong><small class="${s.active.includes(u.formationId)?"on":""}">${s.active.includes(u.formationId)?"戰":"備"}</small></span>
            </button>`).join("")||"<p>沒有此兵種方陣</p>"}</div>
          <div class="tc-recruit"><select id="kind" aria-label="招募兵種">${options(concept.order,k=>trial.prices[k][0]+" 金幣")}</select><button id="hire" class="primary" ${s.formations.length>=trial.owned?"disabled":""}>＋ 招募</button></div>
        </section>
        <section class="tc-edit">
          ${f?`<div class="tc-hero"><span class="tc-icon">${icon(f.kind)}</span><i class="tc-figure" style="${pos(f.kind,f.quality)}"></i></div>
          <div class="tc-info">
            <h2><span class="tc-tier-label">T${f.quality}</span> ${names[f.kind]}</h2><small>${roles[f.kind]}</small>
            <strong>${f.soldierCount}/${trial.maximum[f.quality]} 士兵</strong>
            <meter min="0" max="${trial.maximum[f.quality]}" value="${f.soldierCount}"></meter>
            <button id="active">${active?"移出出戰":"選入出戰"}</button>
            <label class="tc-expansion"><input id="count" aria-label="擴編人數" type="number" min="1" max="${room}" value="1" ${room?"":"disabled"}>
            <button id="grow">${room?"擴編 · "+price:"已滿編"}</button></label>
            <button id="max">滿編 · ${room*price}</button>
            <button id="promote">${f.quality<3?"進階 T"+(f.quality+1)+" · "+trial.promotion[f.quality as 1|2]+" 鐵礦":"品質 T3 · 試玩上限"}</button>
            <details id="tc-more" ${advanced?"open":""}><summary>更多管理</summary>
              <div class="tc-change"><select id="convert" aria-label="轉換兵種">${options(kinds.filter(k=>k!==f.kind),k=>delta(conversion(f,k).charge)+" 金幣")}</select><button id="change">轉換</button></div>
              <small id="fee"></small>
              <button id="clear">免費重置</button><button id="restore">恢復預設 10 陣</button>
            </details><output role="status">${game.saveWarning}</output>
          </div>`:`<div class="tc-info"><h2>軍團編制</h2><p>請先招募方陣</p><button id="clear">免費重置</button><button id="restore">恢復預設 10 陣</button><output role="status">${game.saveWarning}</output></div>`}
        </section>
      </div>
      <footer><span data-playtest-version>試玩 ${playtestRelease?.playtestVersion??"C.2"}</span> · 草原王國 · V4.3 · ${fieldRules} · ${battleProgram.commit??"local"}</footer>
      <aside class="tc-rotate">請將手機轉為橫向</aside>
    </main>`;
    const get=(id:string)=>root.querySelector<HTMLButtonElement>("#"+id)!;
    const list=root.querySelector<HTMLElement>(".tc-list")!;
    list.scrollTop=top;
    root.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach(b=>b.onclick=()=>{
      filter=b.dataset.filter as Kind|"all";render();
      root.querySelector<HTMLElement>(".tc-list")!.scrollTop=0;
    });
    const more=root.querySelector<HTMLDetailsElement>("#tc-more");
    if(more)more.ontoggle=()=>{advanced=more.open};
    list.querySelectorAll<HTMLButtonElement>("button").forEach(b=>b.onclick=()=>send({type:"selectFormation",formationId:b.dataset.id!}));
    get("hire").onclick=()=>{filter="all";send({type:"recruitFormation",kind:get("kind").value as Kind});
      root.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"})};
    get("start").onclick=()=>{
      if(sandbox)return send({type:"startBattle"});
      world();
    };
    for(const restore of [false,true])get(restore?"restore":"clear").onclick=()=>{
      if(window.confirm(restore?"清除現有軍團及布陣記憶，重新購買預設 10 陣？":"清空全部方陣及布陣記憶，並退還完整預算與手續費？"))
        send({type:"resetArmy",restore,confirmed:true});
    };
    if(!f)return;
    const formationId=f.formationId;
    get("active").onclick=()=>send({type:"setActive",formationId,active:!active});
    get("count").oninput=()=>{
      const n=Number(get("count").value);
      const valid=Number.isInteger(n)&&n>0&&n<=room;get("grow").textContent=valid?"擴編 · "+price*n:"人數無效";get("grow").disabled=!valid||n*price>game.view.gold;
    };
    get("max").disabled=!room||room*price>game.view.gold;get("grow").disabled=!room||price>game.view.gold;
    get("grow").onclick=()=>{
      const n=Number(get("count").value);
      if(Number.isSafeInteger(n)&&n>0&&n<=room&&n*price<=game.view.gold)send({type:"expandFormation",formationId,count:n});
    };
    get("max").onclick=()=>send({type:"expandFormation",formationId,count:"max"});
    get("promote").disabled=f.quality>=3||game.view.iron<trial.promotion[f.quality as 1|2];
    get("promote").onclick=()=>{if(window.confirm("進階至 T"+(f.quality+1)+"，消耗 "+trial.promotion[f.quality as 1|2]+" 鐵礦？"))send({type:"promoteFormation",formationId})};
    const target=()=>get("convert").value as Kind;
    const fee=()=>{get("fee").textContent="轉換金額已含手續費 "+conversion(f,target()).fee+" 金幣"};
    get("convert").onchange=fee;fee();
    get("change").onclick=()=>send({type:"convertFormation",formationId,kind:target()});
  }
  if(sandbox)render();else world();
  return {dispose:()=>{stop?.();root.replaceChildren()}};
}
