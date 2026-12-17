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
    root.innerHTML=`<main class="tc">
      <header><h1>IDLEARMY <small>軍團</small></h1><span data-playtest-version>試玩 ${playtestRelease?.playtestVersion??"C.2"}</span>
        <b>${icon("Coins")} 金幣 ${s.gold}</b><b>${icon("Mountain")} 鐵礦 ${s.iron}</b>
        <button id="start" class="primary">${sandbox?"出征":"世界地圖"}</button></header>
      <div class="tc-layout">
        <section class="tc-roster">
          <h2>出戰 ${s.active.length} / ${trial.active} · 持有 ${s.formations.length} / ${trial.owned}</h2>
          <div class="tc-list">${s.formations.map((u,i)=>`
            <button data-id="${u.formationId}" aria-pressed="${f===u}">
              <small>${String(i+1).padStart(2,"0")}</small>${icon(u.kind)}<strong>${names[u.kind]}</strong>
              <span>T${u.quality}</span><span>${u.soldierCount} 人</span>
              <small class="${s.active.includes(u.formationId)?"on":""}">${s.active.includes(u.formationId)?"出戰":"預備"}</small>
            </button>`).join("")||"<p>尚未招募方陣</p>"}</div>
          <div><select id="kind" aria-label="招募兵種">${options(kinds,k=>trial.prices[k][0]+" 金幣")}</select><button id="hire">招募</button></div>
        </section>
        <section class="tc-edit">${f?`
          <div><h2>${names[f.kind]} · T${f.quality} <small title="士官">${icon("Crown")} 士官 T${f.quality}</small></h2>
          <button id="active">${active?"移出出戰":"選入出戰"}</button></div>
          <div><input id="count" aria-label="擴編人數" type="number" min="1" max="${room}" value="1" ${room?"":"disabled"}>
          <button id="grow">${room?"擴編 · "+price:"已滿編"}</button><button id="max">滿編 · ${room*price}</button></div>
          <button id="promote">${f.quality<3?"進階 T"+(f.quality+1)+" · "+trial.promotion[f.quality as 1|2]+" 鐵礦":"試玩品質已達 T3 上限"}</button>
          <div><select id="convert" aria-label="轉換兵種">${options(kinds.filter(k=>k!==f.kind),k=>delta(conversion(f,k).charge)+" 金幣")}</select><button id="change">轉換</button></div>
          <small id="fee"></small>`:"<h2>軍團編制</h2>"}
          <output role="status">${game.saveWarning}</output>
          <div><button id="clear">免費重置</button><button id="restore">恢復預設 10 陣</button></div>
        </section>
      </div>
      <footer>草原王國 · V4.3 · ${fieldRules} · ${battleProgram.commit??"local"}</footer>
    </main>`;
    const get=(id:string)=>root.querySelector<HTMLButtonElement>("#"+id)!;
    const list=root.querySelector<HTMLElement>(".tc-list")!;
    list.scrollTop=top;
    list.querySelectorAll<HTMLButtonElement>("button").forEach(b=>b.onclick=()=>send({type:"selectFormation",formationId:b.dataset.id!}));
    get("hire").onclick=()=>{send({type:"recruitFormation",kind:get("kind").value as Kind});
      root.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"})};
    get("start").onclick=()=>{
      if(sandbox)return send({type:"startBattle"});
      world();
    };
    for(const restore of [false,true])get(restore?"restore":"clear").onclick=()=>{
      if(window.confirm(restore?"清除現有軍團並重新購買預設 10 陣？":"清空全部方陣並退還完整預算與手續費？"))
        send({type:"resetArmy",restore,confirmed:true});
    };
    if(!f)return;
    const formationId=f.formationId;
    get("active").onclick=()=>send({type:"setActive",formationId,active:!active});
    get("count").oninput=()=>{
      const n=Number(get("count").value);
      get("grow").textContent=Number.isInteger(n)&&n>0&&n<=room?"擴編 · "+price*n:"人數無效";
    };
    get("max").disabled=get("grow").disabled=!room;
    get("grow").onclick=()=>send({type:"expandFormation",formationId,count:Number(get("count").value)});
    get("max").onclick=()=>send({type:"expandFormation",formationId,count:"max"});
    get("promote").disabled=f.quality>=3;
    get("promote").onclick=()=>send({type:"promoteFormation",formationId});
    const target=()=>get("convert").value as Kind;
    const fee=()=>{get("fee").textContent="轉換金額已含手續費 "+conversion(f,target()).fee+" 金幣"};
    get("convert").onchange=fee;fee();
    get("change").onclick=()=>send({type:"convertFormation",formationId,kind:target()});
  }
  if(sandbox)render();else world();
  return {dispose:()=>{stop?.();root.replaceChildren()}};
}
