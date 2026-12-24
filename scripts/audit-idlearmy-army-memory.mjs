/* global process, localStorage, console */
import assert from "node:assert/strict";
import {chromium} from "playwright";
const url=process.env.IDLEARMY_URL??"http://127.0.0.1:5177/idlearmy-v4-playtest/?version=4";
const browser=await chromium.launch({headless:true,executablePath:process.env.IDLEARMY_CHROMIUM||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
  for(const [width,height] of [[844,390],[568,320]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:1});
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    const el=s=>page.locator(s),tap=async s=>el(s).tap();
    const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("idlearmy.v4.3.grassland.trial.v1")));
    await page.goto(url);await el(".kingdom").waitFor();
    await tap("#army");
    await el(".tc-gallery.tc-portraits.tc-officers").waitFor();
    assert.equal(await el("[data-id]").count(),10);
    await page.screenshot({path:"/tmp/idlearmy-army-"+width+".png"});
    await tap('[data-filter="shield"]');assert.equal(await el("[data-id]").count(),2);
    await tap('[data-filter="all"]');
    await el("#kind").selectOption("shield");await tap("#hire");assert.equal(await el("[data-id]").count(),11);
    const id=(await save()).state.selected;
    await tap("#active");
    await el("#count").fill("2");await tap("#grow");
    assert.equal((await save()).state.formations.find(f=>f.formationId===id).soldierCount,12);
    page.once("dialog",d=>d.accept());await tap("#promote");
    assert.equal((await save()).state.formations.find(f=>f.formationId===id).quality,2);
    await tap("#start");await tap('[data-stage="1"]');
    assert.equal(await el(".deploy-card.placed").count(),11);
    await tap("#tools4");await tap('[data-save-memory="0"]');
    const base=(await save()).memory.last;
    assert.equal(Object.keys(base).length,11);
    await tap("#memoryDone");
    await el("[data-unit]").first().tap();
    await tap("#tools4");await tap("#withdraw-selected");
    assert.equal(await el(".deploy-card.placed").count(),10);
    await tap("#tools4");await tap('[data-save-memory="1"]');
    await tap('[data-load-memory="0"]');
    assert.deepEqual((await save()).memory.last,base);
    await tap("#batchTools summary");await el("#dockFilter").selectOption("shield");
    assert.equal(await el("[data-unit]").count(),3);
    await el("#dockFilter").selectOption("all");
    await tap('[data-shift="left"]');
    const shifted=(await save()).memory.last;
    assert.notDeepEqual(shifted,base);
    await tap('[data-save-memory="2"]');
    await page.screenshot({path:"/tmp/idlearmy-memory-"+width+".png"});
    await tap('[data-load-memory="0"]');
    await tap("#memoryDone");
    await page.reload();await el(".kingdom").waitFor();await tap('[data-stage="1"]');
    assert.deepEqual((await save()).memory.last,base);
    assert.equal((await save()).memory.slots.filter(Boolean).length,3);
    assert.equal(await el(".deploy-card.placed").count(),11);
    if(width===844){
      await tap("#confirm");await tap('[data-act="skip6"]');await el("#pause").waitFor();
      assert.equal(await el("#map").getAttribute("data-rules"),"v43-soldiers-27-111111");
      await tap("#pause");
      assert.equal(await el("#map").getAttribute("data-live"),await el("#map").getAttribute("data-drawn"));
      assert.deepEqual((await save()).memory.last,base);
    }
    assert.deepEqual(errors,[]);
    console.log("Army & memory browser smoke passed:",width,height);
    await page.close();
  }
}finally{await browser.close()}
