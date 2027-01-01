import "./kingdom.css";
import type {TrialController} from "./controller";
import {current,stages} from "./campaign";
import type {TrialIcon} from "./screen";
import {titles} from "./field";
import {playtestRelease} from "../data/playtest-release";
import {battleProgram} from "../battle/reproduction";
import {fieldRules} from "./plain";

// Trial20 anchors on the cropped grassland campaign art.
const anchors=[[10,84],[20,87],[30,84],[40,88],[53,82],[66,85],[83,75],[91,48],[79,55],[64,49],[50,46],[38,52],[24,45],[11,48],[19,27],[31,12],[43,27],[52,10],[68,27],[84,13]];
export function kingdom(root:HTMLElement,game:TrialController,icon:TrialIcon,army:()=>void,enter:(n:number)=>void){
  const s=game.view,next=current(s.cleared),done=s.cleared.length===stages.length;
  const target=stages[next-1];
  const nodes=stages.map(({no,name,map},i)=>{
    const [x,y]=anchors[i],status=no>next?"locked":no<=s.cleared.length?"taken":"current";
    const text={locked:"未解鎖",current:"目前關卡",taken:"已通關"}[status];
    return `<button class="km-node ${status}" style="left:${x}%;top:${y}%" data-stage="${no}"
      aria-label="第 ${no} 關 ${name} · ${titles[map]} · ${text}" ${no>next?"disabled":""}>
      ${status==="taken"?'<span class="km-flag">'+icon("Crown")+'</span>':""}
      <strong>${no}</strong><span class="km-label">${name}</span></button>`;
  });
  root.innerHTML=`<main class="kingdom" data-rules="${fieldRules}" data-sha="${battleProgram.commit??"local"}">
    <header><div class="km-title">${icon("Crown")}<div><small>第一世界</small><h1>草原王國</h1></div></div>
      <div class="km-progress"><span>征服進度 · ${s.cleared.length} / ${stages.length}</span><meter value="${s.cleared.length}" max="${stages.length}"></meter></div>
      <b id="coins">${icon("Coins")} ${s.gold.toLocaleString("zh-TW")}</b>
      <b id="iron">${icon("Mountain")} ${s.iron.toLocaleString("zh-TW")}</b>
      <button id="army">${icon("shield")} 軍團管理</button>
    </header>
    <section class="km-map">

      ${nodes.join("")}
    </section>
    <footer>
      <div><small>${done?"草原王國 · 20 / 20":"第 "+next+" 關 · "+titles[target.map]}</small>
      <strong>${done?"試玩完成":target.name}</strong></div>
      <div class="km-reward">${done?"已全數通關 · 可重挑":`首勝 ${icon("Coins")} ${target.gold} ${icon("Mountain")} ${target.iron}`}</div>
      <div class="km-build"><small>草原王國</small><small data-playtest-version>試玩 ${playtestRelease?.playtestVersion}</small></div>
    </footer><output>${game.saveWarning||(!s.active.length?"尚無出戰方陣，請先前往軍團管理":"")}</output>
    <aside>請將手機轉為橫向</aside>
  </main>`;
  root.querySelector<HTMLButtonElement>("#army")!.onclick=army;
  root.querySelectorAll<HTMLButtonElement>("[data-stage]").forEach(b=>b.onclick=()=>enter(Number(b.dataset.stage)));
}
