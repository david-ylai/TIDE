import {label,verdict,type Summary} from "./report";
import {titles} from "./field";

export function overview(r:Summary){
  const p=r.result.remainingPower;
  return `<div class="de-stats">
    <span>戰鬥時間<b>${r.result.seconds.toFixed(1)} 秒</b></span>
    <span>士兵生還<b>${Math.round(r.survived*100/r.soldiers)}% · ${r.survived}/${r.soldiers}</b></span>
    <span>擊殺<b>${r.kills}</b></span>
    <span>士官生還<b>${r.officers}/${r.officerCount}</b></span>
    <span>剩餘戰力<b>${p[0].toFixed(1)} : ${p[1].toFixed(1)}</b></span></div>`;
}
export function details(host:HTMLElement,recent:readonly Summary[],close:()=>void){
  const modal=document.createElement("section");
  modal.className="de-report";
  host.append(modal);
  let index=0,side="blue",order:"dealt"|"taken"|"kills"="dealt";
  function show(){
    const r=recent[index];
    const rows=r.rows.filter(u=>u.armyId===side);
    const total=rows.reduce((n,u)=>n+u.dealt,0);
    modal.innerHTML=`<header><b>詳細戰報</b>
    <select aria-label="最近戰報">${recent.map((s,i)=>`<option value="${i}" ${index===i?"selected":""}>#${recent.length-i} ${titles[s.mapId]} · ${verdict(s.result)} · ${s.result.seconds.toFixed(1)}s</option>`).join("")}</select>
    <button id="closeReport">返回</button></header>
    ${overview(r)}
    <nav><button data-side="blue" aria-pressed="${side==="blue"}">我軍</button>
    <button data-side="red" aria-pressed="${side==="red"}">敵軍</button>
    <select aria-label="排序"><option value="dealt">輸出排序</option><option value="kills">擊殺排序</option><option value="taken">承傷排序</option></select></nav>
    <div class="de-scroll"><table><thead><tr><th>方陣</th><th>參戰</th><th>生還</th><th>陣亡</th><th>輸出</th><th>占比</th><th>擊殺</th><th>承傷</th><th>士官</th></tr></thead><tbody>
    ${rows.sort((a,b)=>b[order]-a[order]).map(u=>`<tr><td>${r.rows.filter(v=>v.armyId===side).indexOf(u)+1} · ${label[u.kind]} T${u.quality}</td><td>${u.total}</td><td>${u.alive}</td><td>${u.dead}</td><td>${u.dealt.toFixed(1)}</td><td>${total?(u.dealt*100/total).toFixed(1)+"%":"—"}</td><td>${u.kills}</td><td>${u.taken.toFixed(1)}</td><td>${u.officer?"生還":"陣亡"}</td></tr>`).join("")}</tbody></table></div>`;
    const [history,sort]=modal.querySelectorAll("select");
    history.onchange=()=>{index=Number(history.value);show()};
    sort.value=order;
    sort.onchange=()=>{order=sort.value as typeof order;show()};
    modal.querySelectorAll<HTMLButtonElement>("[data-side]").forEach(b=>b.onclick=()=>{side=b.dataset.side!;show()});
    modal.querySelector<HTMLButtonElement>("#closeReport")!.onclick=()=>{modal.remove();close()};
  }
  show();
}
