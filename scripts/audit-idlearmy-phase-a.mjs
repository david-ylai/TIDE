/* global process, document */
import assert from "node:assert/strict";
import { log } from "node:console";
import { URL } from "node:url";
import { chromium } from "playwright";

const url=process.env.IDLEARMY_URL??"http://127.0.0.1:5177/?version=4";
const sha=process.env.IDLEARMY_EXPECTED_SHA;
const rules="v4-archetypes-playtest-1";
const cases=[
  ["U1","劍士與盾兵｜方向防禦",42],["U2","盾槍防線｜跨陣支援",58],
  ["U3","特殊入口｜弓兵重新接戰",97],["U4","低地弓兵｜合法登坡",27],
  ["U5","騎兵一對三｜衝後近戰",104],["U6","長槍拒馬｜騎兵正面",37],
  ["U7","正式一陣寬橋｜騎兵通行",52],["U8","五兵種｜屬性與協同",150],
];
const browser=await chromium.launch({headless:true,channel:process.platform==="win32"?"msedge":undefined});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("requestfailed",r=>errors.push(r.url()+": "+r.failure()?.errorText));
  page.on("response",r=>{if(r.status()>=400)errors.push(r.url()+": "+r.status());});
  assert.ok((await page.goto(url))?.ok());
  const status=page.locator("[data-status]"),selector=page.locator("[data-scenario]");
  const button=name=>page.locator(`[data-action="${name}"]`);
  await status.filter({hasText:rules}).waitFor();
  assert.equal(await selector.inputValue(),"U1");
  assert.ok((await page.locator("h1").textContent()).includes("V4.3"));
  assert.deepEqual(await selector.locator("option").allTextContents(),cases.map(c=>c[1]));
  const release=await page.locator("[data-playtest-version]").textContent();
  assert.match(release,/^試玩 \d{10}$/);
  if(sha) {
    assert.ok((await status.textContent()).includes(sha));
    const r=await page.request.get(new URL("playtest-build.json",url).href+"?audit="+Date.now());
    assert.ok(r.ok());
    const manifest=await r.json();
    assert.equal(manifest.commit,sha);assert.equal(manifest.rulesVersion,rules);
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
      const expected=version==="latest"?rules:id==="U3"||id==="U4"?"v4-engagement-bow-ascent-1":
        id==="U7"?"v4-engagement-formation-bridges-1":"v4-engagement-mounted-routing-1";
      assert.ok((await status.textContent()).includes(expected));
      assert.equal(await status.getAttribute("data-attack-percent"),"140");
      assert.equal(await button("speed").textContent(),"1×");
      assert.match(await status.textContent(),/^0\.0 \/ /);
    }
  }
  await selector.selectOption("U1");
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
  assert.equal(debug.consumerFailure,undefined);assert.equal(debug.rendererFailure,undefined);
  const alive=debug.units.filter(u=>u.hp>0).length;
  assert.ok((await status.textContent()).includes(`繪製 ${alive} 人`));
  await button("overlay").tap();
  assert.equal(await button("overlay").getAttribute("aria-pressed"),"true");
  await page.screenshot({path:"dist/v43a-mobile.png"});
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
  log("390x844",release,"8 unit scenes, V4.2 comparison, 140%, 1x live combat, pause/reset/2x/4x, archetype IDs, all live soldiers drawn, history and resources passed");
} finally {await browser.close();}
