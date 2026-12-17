/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { URL } from "node:url";
import { chromium } from "playwright";

const url=process.env.IDLEARMY_URL??"http://127.0.0.1:5177/?version=4";
const sha=process.env.IDLEARMY_EXPECTED_SHA;
const rules="v4-role-tactics-reengage-1";
const cases=[
  ["T1","五兵種｜職責與協同",150],["T2","多方陣｜戰區分派",105],
  ["T3","盾槍｜自動前後支援",58],["T4","正面後排側翼｜同步作戰",132],
  ["T5","局部突破｜鄰線支援",118],
];
const browser=await chromium.launch({headless:true,channel:process.platform==="win32"?"msedge":undefined});
try {
  for(const [width,height] of [[844,390],[1280,800]]){
    const trial=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:width<900});
    const faults=[];
    trial.on("pageerror",e=>faults.push(e.message));
    await trial.goto(url);
    const at=s=>trial.locator(s);
    await at("#start").waitFor();
    assert.match(await at("footer").textContent(),/v4-army-deployment-1/);
    if(sha)assert.ok((await at("footer").textContent()).includes(sha));
    assert.equal(await at("[data-id]").count(),10);
    assert.ok((await at("header").textContent()).includes("3400"));
    assert.equal(await trial.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
    await trial.screenshot({path:"dist/army-"+width+".png"});
    trial.once("dialog",d=>d.dismiss());
    await at("#clear").tap();
    assert.equal(await at("[data-id]").count(),10);
    await at("#hire").tap();
    await at("#active").tap();
    await at("#max").tap();
    await at("#promote").tap();
    await at("#convert").selectOption("cavalry");
    await at("#change").tap();
    assert.match(await at("[aria-pressed=true]").textContent(),/騎兵.*T2.*20 人/s);
    await at("#start").tap();
    assert.equal(await at("[data-map]").count(),3);
    for(const id of ["M01","M02","M03"]){
      await at("[data-map="+id+"]").tap();
      assert.equal(await at(".deploy-card.placed").count(),11);
      await at("[data-unit]").first().tap();
      await at("#tools4").tap();
      await at("#withdraw-selected").tap();
      assert.equal(await at(".deploy-card.placed").count(),10);
      await at("#undo-deployment").tap();
      assert.equal(await at(".deploy-card.placed").count(),11);
      if(width===844&&id==="M01"){
        const first=at("[data-unit]").first();
        const cell=()=>first.getAttribute("data-cell");
        const drag=async(x,y,a,b)=>{
          await trial.mouse.move(x,y);
          await trial.mouse.down();
          await trial.mouse.move(a,b,{steps:6});
          await trial.mouse.up();
        };
        await drag(352,161,352,185);
        assert.equal(await cell(),"L06-01");
        await drag(352,185,715,185);
        assert.equal(await cell(),"L06-01");
        await trial.touchscreen.tap(492,161);
        assert.match(await at("#status").textContent(),/敵軍/);
        await at("#enemy-inspector").tap();
        await at("#undo-deployment").tap();
        const session=await trial.context().newCDPSession(trial);
        const touch=(type,...xy)=>session.send("Input.dispatchTouchEvent",{type,
          touchPoints:xy.map(([x,y],id)=>({x,y,id}))});
        await touch("touchStart",[352,161]);
        await touch("touchMove",[310,138]);
        await touch("touchStart",[310,138],[534,208]);
        await touch("touchMove",[274,138],[650,208]);
        await touch("touchEnd");
        assert.equal(await cell(),"L05-01");
        await first.tap();
        await trial.touchscreen.tap(277,153);
        assert.equal(await cell(),"L05-02");
        await at("#undo-deployment").tap();
      }
      await trial.screenshot({path:"dist/"+id+"-plan-"+width+".png"});
      if(id==="M01"||process.env.IDLEARMY_SMOKE_ALL_VIEWPORTS==="1"){
        const canvas=at("canvas#map");
        async function run(retry){
          await at(retry?"[data-act=retryExample]":"#confirm").tap();
          await trial.waitForFunction(()=>document.querySelector("canvas").dataset.tick==="0");
          if(retry)await at("[data-act=skip6]").tap();
          await at("#pause").waitFor();
          await trial.waitForFunction(()=>Number(document.querySelector("canvas").dataset.tick)>=5);
          await at("#pause").tap();
          assert.equal(await canvas.getAttribute("data-rules"),"v4-army-deployment-1");
          assert.equal(await canvas.getAttribute("data-live"),await canvas.getAttribute("data-drawn"));
          assert.equal(Number(await canvas.getAttribute("data-live")),241);
          await at("#speed").tap();
          await at("#speed").tap();
          await at("#pause").tap();
          await trial.waitForFunction(()=>Number(document.querySelector("canvas").dataset.tick)>=58);
          await trial.screenshot({path:"dist/"+id+"-battle-"+width+".png"});
          await at("[data-act=r01Details]").waitFor({timeout:150000});
          if(await at("#r01-skip").isVisible())await at("#r01-skip").tap();
        }
        await run(false);
        await trial.screenshot({path:"dist/"+id+"-end-"+width+".png"});
        await at("[data-act=r01Details]").tap();
        assert.equal(await at(".rr-row").count(),11);
        await at("[data-side=enemy]").tap();
        await at("[data-metric=damageTaken]").tap();
        assert.equal(await at(".rr-row").count(),10);
        await trial.screenshot({path:"dist/"+id+"-report-"+width+".png"});
        await at("[data-act=backSettlement]").tap();
        if(id==="M01"){
          const first=await canvas.getAttribute("data-session");
          await run(true);
          assert.notEqual(await canvas.getAttribute("data-session"),first);
        }
        await at("[data-act=backDeployment]").tap();
        log(width,id,"battle and report OK");
      }
      await at("#tools4").tap();
      await at("#maps").tap();
    }
    await at("#army").tap();
    assert.equal(await at("[data-id]").count(),11);
    trial.once("dialog",d=>d.accept());
    await at("#clear").tap();
    await at("#start").tap();
    assert.match(await at("output").textContent(),/選入/);
    trial.once("dialog",d=>d.accept());
    await at("#restore").tap();
    assert.equal(await at("[data-id]").count(),10);
    assert.deepEqual(faults,[]);
    log(width,height,await at("[data-playtest-version]").textContent(),"army, combat, return and reset passed");
    await trial.close();
  }
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",r=>errors.push(r.url()+": "+r.failure()?.errorText));
  page.on("response",r=>{if(r.status()>=400)errors.push(r.url()+": "+r.status());});
  const history=new URL(url);
  history.searchParams.set("review","b1");
  assert.ok((await page.goto(history.href))?.ok());
  const status=page.locator("[data-status]"),selector=page.locator("[data-scenario]");
  const button=name=>page.locator(`[data-action="${name}"]`);
  await status.filter({hasText:rules}).waitFor();
  assert.equal(await selector.inputValue(),"T1");
  assert.ok((await page.locator("h1").textContent()).includes("V4.3"));
  assert.deepEqual(await selector.locator("option").allTextContents(),cases.map(c=>c[1]));
  const release=await page.locator("[data-playtest-version]").textContent();
  assert.match(release,/^試玩 \d{10}$/);
  if(sha) {
    assert.ok((await status.textContent()).includes(sha));
    const r=await page.request.get(new URL("playtest-build.json",url).href+"?audit="+Date.now());
    assert.ok(r.ok());
    const manifest=await r.json();
    assert.equal(manifest.commit,sha);assert.equal(manifest.rulesVersion,"v4-army-deployment-1");
    assert.equal(manifest.branch,"nightly/idlearmy-v4-v01");
    assert.equal(release,`試玩 ${manifest.playtestVersion}`);
  }
  for(const [id,,count] of cases) {
    await selector.selectOption(id);
    assert.equal(await page.locator("[data-deployment-control]").isVisible(),false);
    for(const version of ["baseline","latest"]) {
      await button("rule-"+version).tap();
      assert.equal(await selector.inputValue(),id);
      assert.ok((await status.textContent()).includes(`繪製 ${count} 人`));
      const expected=version==="latest"?rules:"v4-role-tactics-playtest-1";
      assert.ok((await status.textContent()).includes(expected));
      assert.equal(await status.getAttribute("data-attack-percent"),"140");
      assert.equal(await button("speed").textContent(),"1×");
      assert.match(await status.textContent(),/^0\.0 \/ /);
    }
  }
  await selector.selectOption("T1");
  const canvas=page.locator("canvas");
  const signature=()=>canvas.evaluate(c=>{
    const bytes=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let hash=0;for(let i=0;i<bytes.length;i+=92)hash=(hash*33+bytes[i])|0;
    return hash;
  });
  const initial=await signature();
  await button("play").tap();
  await page.waitForFunction(()=>parseFloat(document.querySelector("[data-status]").textContent)>=3,null,{timeout:20000});
  assert.notEqual(await signature(),initial);
  await button("play").tap();
  const paused=await status.textContent();await page.waitForTimeout(200);
  assert.equal(await status.textContent(),paused);
  await page.locator("[data-diagnostics] summary").tap();
  await page.waitForFunction(()=>document.querySelector("[data-diagnostics] pre").textContent.startsWith("{"));
  const debug=JSON.parse(await page.locator("[data-diagnostics] pre").textContent());
  assert.ok(debug.units.some(u=>u.archetypeId==="swordsman"));
  assert.ok(debug.units.some(u=>u.archetypeId==="shield"));
  assert.ok(debug.formations.some(f=>f.command?.tactic?.candidates.length>0));
  assert.ok(debug.formations.some(f=>f.command?.tactic?.reason));
  assert.equal(debug.consumerFailure,undefined);assert.equal(debug.rendererFailure,undefined);
  const alive=debug.units.filter(u=>u.hp>0).length;
  assert.ok((await status.textContent()).includes(`繪製 ${alive} 人`));
  await button("overlay").tap();
  assert.equal(await button("overlay").getAttribute("aria-pressed"),"true");
  await page.screenshot({path:"dist/v43b1-mobile.png"});
  await button("speed").tap();assert.equal(await button("speed").textContent(),"2×");
  await button("speed").tap();assert.equal(await button("speed").textContent(),"4×");
  await button("load").tap();assert.equal(await button("speed").textContent(),"1×");
  assert.match(await status.textContent(),/^0\.0 \/ /);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false);
  await page.locator('[data-review-entry="melee"]').tap();
  await status.filter({hasText:"v4-engagement-melee-trial-1"}).waitFor();
  await page.locator('[data-review-entry="arms"]').tap();await status.filter({hasText:rules}).waitFor();
  await page.locator('[data-review-entry="rejoin"]').tap();
  await status.filter({hasText:"v4-engagement-local-rejoin-1"}).waitFor();
  assert.deepEqual(errors,[]);
  log("390x844",release,"5 tactical scenes, Phase B comparison, 140%, 1x live combat, pause/reset/2x/4x, decision reasons, all live soldiers drawn, history and resources passed");
} finally {await browser.close();}
