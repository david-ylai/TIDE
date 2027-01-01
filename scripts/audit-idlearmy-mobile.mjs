/* global process, document, localStorage */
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
const browser=await chromium.launch({headless:true,executablePath:process.env.IDLEARMY_CHROMIUM||undefined,channel:process.platform==="win32"?"msedge":undefined});
try {
  for(const [width,height] of [[844,390],[1280,800]]){
    const trial=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:width<900});
    const faults=[];
    trial.on("pageerror",e=>faults.push(e.message));
    await trial.goto(url);
    const at=s=>trial.locator(s);
    const all=process.env.IDLEARMY_TEN==="1"&&width===844;
    const press=async sel=>at(sel).tap();
    const act=a=>press("[data-act="+a+"]");
    const first=at("[data-unit]").first();
    const save=()=>trial.evaluate(()=>JSON.parse(localStorage.getItem("idlearmy.v4.3.grassland.trial.v1")));
    await at(".kingdom").waitFor();
    if(sha)assert.equal(await at(".kingdom").getAttribute("data-sha"),sha);
    assert.equal(await at("[data-stage]:disabled").count(),19);
    await trial.screenshot({path:"dist/world-"+width+".png"});
    await press("#army");
    assert.equal(await at("[data-id]").count(),10);
    assert.match(await at("header").textContent(),/3400/);
    await press("#start");
    async function battle(retry=false){
      if(retry)await act("retryExample");else await press("#confirm");
      await trial.waitForFunction(()=>document.querySelector("#map").dataset.tick==="0");
      if(retry)await trial.evaluate(()=>document.querySelector("[data-act=skip6]")?.click());
      await press("#pause");
      const canvas=at("#map");
      assert.equal(await canvas.getAttribute("data-rules"),"v43-soldiers-46-hold-111111");
      assert.equal(await canvas.getAttribute("data-live"),await canvas.getAttribute("data-drawn"));
      await press("#speed");await press("#speed");await press("#pause");
      await at("#dialog[data-tone]").waitFor({timeout:180000});
      if(await at("#r01-skip").isVisible())await press("#r01-skip");
      return at("#dialog").getAttribute("data-tone");
    }
    for(let no=1;no<=(all?20:1);no++){
      if(no>1){
        await press("#army");
        if(no===2)for(const kind of ["archer","spearman"]){
          await at("#kind").selectOption(kind);await press("#hire");await press("#active");
        }
        if(no>=3){
          for(const quality of [1,2])for(const f of (await save()).state.formations){
            if(f.quality===quality&&(await save()).state.iron>=(quality===1?100:200)){
              await press("[data-id="+f.formationId+"]");trial.once("dialog",d=>d.accept());await press("#promote");
            }
          }
          for(const f of (await save()).state.formations){
            if(f.soldierCount<20&&(await save()).state.gold>=(f.kind==="cavalry"?900:600)){
              await press("[data-id="+f.formationId+"]");await press("#max");
            }
          }
        }
        await press("#start");
      }
      const select=()=>press('[data-stage="'+no+'"]');
      await select();
      if(no===2){await press("#tools4");await press("#autoMemory");await press("#memoryDone");}
      if(no===1){
        await at('#map[data-ranks="100:70"]').waitFor();
        if(width===844){
          await at("#map").evaluate(canvas=>Promise.all(canvas.getAnimations().map(a=>a.finished)));
          await trial.touchscreen.tap(754,162);
          await at("#enemy-inspector").waitFor();
          assert.match(await at("#enemy-inspector").textContent(),/盾兵/);
          await press("[data-act=closeEnemy]");
        }
        await press("#reserve-toggle");await first.tap();await press("#tools4");await press("#withdraw-selected");
        assert.equal(await at(".deploy-card.placed").count(),9);
        await press("#undo-deployment");
        assert.equal(await at(".deploy-card.placed").count(),10);
        if(all){
          await press("#tools4");
          trial.once("dialog",d=>d.accept());await press("#clear-deployment");
          assert.ok(await at("#confirm").isDisabled());
          await first.tap();await trial.touchscreen.tap(214,162);
          assert.equal(await battle(),"loss");
          assert.equal(await battle(true),"loss");
          assert.equal((await save()).state.rewards.length,0);
          await act("world");await press("#army");
          await press("#tc-more summary");trial.once("dialog",d=>d.accept());await press("#restore");await press("#start");await select();
        }
        if(width===844){
          await at("#map").evaluate(canvas=>Promise.all(canvas.getAnimations().map(a=>a.finished)));
          await trial.mouse.move(214,162);await trial.mouse.down();
          await trial.mouse.move(214,184,{steps:6});await trial.mouse.up();
          assert.equal(await first.getAttribute("data-cell") ,"L07-01");
          await press("#undo-deployment");
          const session=await trial.context().newCDPSession(trial);
          const touch=(type,...xy)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:xy.map(([x,y],id)=>({x,y,id}))});
          await touch("touchStart",[347,160]);await touch("touchMove",[310,138]);
          await touch("touchStart",[310,138],[534,208]);await touch("touchMove",[274,138],[650,208]);
          await touch("touchEnd");assert.equal(await first.getAttribute("data-cell") ,"L06-01");
          await trial.reload();await select();
          await press("#reserve-toggle");await first.tap();await trial.touchscreen.tap(171,162);
          assert.equal(await first.getAttribute("data-cell") ,"L06-02");
          await press("#undo-deployment");
        }
      }
      const before=(await save()).state;
      const tone=await battle();
      if(tone!=="win")await trial.screenshot({path:"dist/loss-"+no+".png"});
      assert.equal(tone,"win","stage "+no);
      const state=(await save()).state;
      assert.equal(state.rewards.length,no);
      const reward=state.rewards.at(-1);
      assert.equal(state.gold,before.gold+reward.gold);
      assert.equal(state.iron,before.iron+reward.iron);
      if(no===1){
        await trial.screenshot({path:"dist/clear-"+width+".png"});
        await act("r01Details");
        assert.equal(await at(".rr-row").count(),10);
        await press("[data-side=enemy]");await press("[data-metric=damageTaken]");
        assert.equal(await at(".rr-row").count(),7);
        await act("backSettlement");
        await battle(true);
        assert.deepEqual((await save()).state,state);
      }
      await act("world");
      await trial.reload();
      await at(".kingdom").waitFor();
      assert.equal(await at(".taken").count(),no);
      assert.equal(await at("[data-stage]:disabled").count(),Math.max(19-no,0));
      assert.deepEqual((await save()).state,state);
      log(width,no,tone,state.gold,state.iron);
    }
    if(all){assert.match(await at("footer").textContent(),/試玩完成/);await trial.screenshot({path:"dist/completed.png"})}
    assert.deepEqual(faults,[]);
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
    assert.equal(manifest.commit,sha);assert.equal(manifest.rulesVersion,"v43-soldiers-46-hold-111111");
    assert.equal(manifest.branch,process.env.SOURCE_BRANCH ?? "nightly/idlearmy-v4-v01");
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
