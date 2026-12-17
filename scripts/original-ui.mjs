import {readFileSync} from "node:fs";
// Pin the supplied revision. Never execute the demo controller or example battles.
export function originalUi(){
 const html=readFileSync("design-assets/IDLEARMY_V43_UI_R01_R05_V0.6.html","utf8");
 const lines=html.split(/\r?\n/), part=(a,b=a)=>lines.slice(a-1,b).join("\n");
 if(!part(842).includes("function r01Content")||!part(968).includes("function start6"))throw Error("UI source revision mismatch");
 const css=Array.from(html.matchAll(/<style>([\s\S]*?)<\/style>/g),m=>m[1]).join("\n");
 const deployment=part(542,560).replace(/<svg aria-label="可部署[^]*?<\/svg><\/div><div class="battle-hud"/,'<canvas id="map"></canvas><svg id="tokens"></svg></div><div class="battle-hud"')
 +'</div>'+part(562).replace(/<article[^]*?<\/article><\/div><div class="dock-track"/,'</div><div class="dock-track"');
 const shell='<style>'+css+'</style><div class="game-shell">'+part(540).replace(/<div id="resources".*/, '</header>')+deployment+'</div>'+part(565).split('<script>')[0]
 .replace(/<div class="map-switch">.*?<\/div>/,'<div class="map-switch"><button id="maps">戰場</button><button id="restorePlan">上次配置</button></div>')
 .replace(/<div class="modes6">.*?<\/div>/,'');
 const code=[
 part(568),part(570,575).replace("gold:CFG.gold,iron:CFG.iron,",""),part(577,601),part(624,625+4),part(631,632),part(660),part(706),part(740,828),
 part(840,843).replace("o.resolution==='unresolved'","['draw','unresolved'].includes(o.resolution)").replaceAll("sameConfiguration(a.setup,captureSetup())","true").replace(" · 示例","")
 .replace("if(scene)$('r01-scene').append(scene.cloneNode(true));","$('r01-scene').style.background='center/100% 100% url('+$('map').toDataURL()+')';"),
 part(869,904).replace("sameConfiguration(a.setup,captureSetup())","true"), "reportOverview(r);",part(906,911).replace("['tactics','配置比較'],",""),
 part(926),part(928,929),part(949,950),part(951),part(957,995)," }",part(998,1001),
 "function enemy(f,lane){"+part(944).slice(part(944).indexOf("$('enemy-inspector').innerHTML")).replace(/<button class="ei-all".*?<\/button>/,"").split(";tell(")[0]+";}",
 ].join("\n").replaceAll("模擬戰果","實戰").replaceAll("最近 12 場","最近 5 場").replace(/<button [^>]*data-act="(?:reportFixtures|r01Fixtures)"[^>]*>測試情境<\/button>/g,"");
 return "export const shell="+JSON.stringify(shell)+";\n"+code+`
 const maps={};
 export function report(data,names){
 Object.assign(maps,names);
 reportSession.history=data; reportSession.current=data.at(-1);
 resetRank();r01ReportReturn=true;r01Open(true)
 }
 export function sound(){victorySilent=!victorySilent;syncSound6();if(victorySilent){silence6();endVictory()}else primeVictory()}
 export function navigate(a,d){
 if(a==='r01Skip')return r01Stop();
 if(a==='vReplay'||a==='backSettlement')return r01Open(a==='vReplay');
 if(a==='vSound'){sound();return r01Open(false)}
 if(a==='reportTab')reportSession.tab=d.tab;
 if(a==='reportSelect')reportSelected=Number(d.id);
 if(a==='reportMetric')reportMetric=d.metric;
 if(a==='reportSide'){reportSide=d.side;reportSelected=null}
 if(a==='archiveVisit')archiveId=Number(d.id);
 if(a==='r01Details'||a.startsWith('report')||a==='archiveVisit'){
 r01Cleanup();const dialog=$('dialog');dialog.className='dialog result-screen';dialog.innerHTML=resultContent()
 }
 }
 export function cleanup(){silence6();r01Cleanup();$('overlay').classList.remove('open');state.modal=null}
 export {enemy,state,defs,officerCard,officerToken,syncDockNav,scrollDock,primeVictory,start6,frame6,clear6,syncSound6};
 `;
}
