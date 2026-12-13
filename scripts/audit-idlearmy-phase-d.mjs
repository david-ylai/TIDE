/* global process, document, requestAnimationFrame, performance */
import assert from "node:assert/strict";
import { log as consoleLog } from "node:console";
import { URL } from "node:url";
import { chromium } from "playwright";
const url = process.env.IDLEARMY_URL ?? "http://127.0.0.1:5177/?version=4";
const sha = process.env.IDLEARMY_EXPECTED_SHA, rules = "v4-engagement-mounted-routing-1";
const cases = [
  ["DM","五兵種混戰",150],["DF","以少勝多",104],["DO","優勢軍團碾壓",100],
  ["DR","側翼突破與逆轉觀察",132],["DT","相同兵力不同布陣",132],
  ["DN","狹窄地形盾槍固守",89],["DDM","中型軍團戰鬥",132],["DDL","大型軍團戰鬥",312],
];
const browser = await chromium.launch({headless:true,channel:process.platform==="win32"?"msedge":undefined});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",r=>errors.push(r.url()+": "+r.failure()?.errorText));
  page.on("response",r=>{if(r.status()>=400)errors.push(r.url()+": "+r.status());});
  assert.ok((await page.goto(url))?.ok());
  const status=page.locator("[data-status]"), selector=page.locator("[data-scenario]");
  const button=name=>page.locator(`[data-action="${name}"]`);
  await status.filter({hasText:rules}).waitFor();
  assert.equal(await selector.inputValue(),"DM");
  assert.deepEqual(await selector.locator("option").allTextContents(),cases.map(c=>c[1]));
  assert.ok((await page.locator("h1").textContent()).includes("Phase D"));
  const release=await page.locator("[data-playtest-version]").textContent();
  assert.match(release,/^試玩 \d{10}$/);
  if(sha) {
    assert.ok((await status.textContent()).includes(sha));
    const response=await page.request.get(new URL("playtest-build.json",url).href+"?audit="+Date.now());
    assert.ok(response.ok());
    const data=await response.json();
    assert.equal(data.commit,sha);assert.equal(data.branch,"nightly/idlearmy-v4-v01");
    assert.equal(data.rulesVersion,rules);assert.equal(release,`試玩 ${data.playtestVersion}`);
  }
  for(const [id,,count] of cases) {
    await selector.selectOption(id);
    assert.equal(await page.locator("[data-deployment-control]").isVisible(),id==="DT");
    const config=await status.getAttribute("data-configuration");
    assert.ok((await status.textContent()).includes(`繪製 ${count} 人`));
    assert.equal(await status.getAttribute("data-attack-percent"),"140");
    for(const variant of ["baseline","latest"]) {
      await button("rule-"+variant).tap();
      assert.equal(await selector.inputValue(),id);
      assert.equal(await status.getAttribute("data-configuration"),config);
      assert.equal(await status.getAttribute("data-feedback"),variant==="latest"?"on":"off");
      assert.equal(await button("speed").textContent(),"1×");
      assert.match(await status.textContent(),/^0\.0 \/ /);
    }
  }
  await selector.selectOption("DT");
  const deployments=page.locator("[data-deployment]");
  for(const layout of ["front","screen","concentration","flank"]) {
    await deployments.selectOption(layout);
    await button("rule-baseline").tap();assert.equal(await deployments.inputValue(),layout);
    await button("rule-latest").tap();assert.equal(await deployments.inputValue(),layout);
  }
  for(const [id,variant] of [["DM","baseline"],["DM","latest"],["DDL","baseline"],["DDL","latest"]]) {
    await selector.selectOption(id);await button("rule-"+variant).tap();await button("play").tap();
    await page.waitForFunction(()=>parseFloat(document.querySelector("[data-status]").textContent)>=3,null,{timeout:30000});
    const sample=await page.evaluate(async()=>{
      const frames=[],renders=[],wall=performance.now();
      const start=parseFloat(document.querySelector("[data-status]").textContent);
      let previous=wall;
      await new Promise(resolve=>{
        const frame=now=>{
          frames.push(now-previous);previous=now;
          renders.push(Number(document.querySelector("[data-status]").dataset.renderMs));
          if(frames.length<120)requestAnimationFrame(frame);else resolve();
        };requestAnimationFrame(frame);
      });
      const wallSeconds=(performance.now()-wall)/1000;
      const simSeconds=parseFloat(document.querySelector("[data-status]").textContent)-start;
      const sorted=renders.slice().sort((a,b)=>a-b);
      return {wallSeconds,simSeconds,actualSpeed:simSeconds/wallSeconds,
        meanRenderMs:renders.reduce((a,b)=>a+b,0)/renders.length,p95RenderMs:sorted[Math.floor(sorted.length*.95)],
        meanFrameMs:frames.reduce((a,b)=>a+b,0)/frames.length};
    });
    consoleLog("D-MOBILE",id,variant,JSON.stringify(sample));
    if(id==="DM" && variant==="latest")await page.screenshot({path:"dist/phase-d-mobile.png"});
    await button("play").tap();
    const paused=await status.textContent();await page.waitForTimeout(200);
    assert.equal(await status.textContent(),paused);
    await button("speed").tap();assert.equal(await button("speed").textContent(),"2×");
    await button("speed").tap();assert.equal(await button("speed").textContent(),"4×");
    await button("load").tap();assert.equal(await button("speed").textContent(),"1×");
  }
  await page.locator("[data-diagnostics] summary").tap();await button("overlay").tap();
  assert.equal(await button("overlay").getAttribute("aria-pressed"),"true");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  await page.locator('[data-review-entry="melee"]').tap();
  await status.filter({hasText:"v4-engagement-melee-trial-1"}).waitFor();
  await page.locator('[data-review-entry="arms"]').tap();await status.filter({hasText:rules}).waitFor();
  await page.locator('[data-review-entry="rejoin"]').tap();
  await status.filter({hasText:"v4-engagement-local-rejoin-1"}).waitFor();
  assert.equal(await selector.inputValue(),"A");assert.deepEqual(errors,[]);
  consoleLog("390x844:",release,"8 scenes, 4 deployments, same-input feedback comparison, pause/reset/1x/2x/4x and historical entries passed");
} finally {await browser.close();}
