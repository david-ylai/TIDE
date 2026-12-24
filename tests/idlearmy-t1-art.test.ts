import { expect, it } from "vitest";
import { trialVisuals } from "../src/data/unit-visuals";
import { pose } from "../src/idlearmy/trial/t1-art";
import type { BattleUnitView } from "../src/battle-core/domain";
import { SpriteAtlas } from "../src/rendering/sprite-atlas";

it("ships twenty T1 lossless sheets with the declared 12 x 5 cells",async()=>{
  const fsModule = "node:fs";
  const { readFileSync } = await import(fsModule);
  const files=new Set<string>();
  for(const role of ["soldier","officer"] as const){
    for(const visual of trialVisuals(role)){
      for(const asset of Object.values(visual.lods[0].sprite)){
        const file="public/idlearmy/"+asset!.src.split("idlearmy/")[1];
        const data=readFileSync(file);
        expect(data.toString("ascii",12,16)).toBe("VP8L");
        const size=data.readUInt32LE(21);
        expect((size&16383)+1).toBe(asset!.frameWidth*12);
        expect(((size>>>14)&16383)+1).toBe(asset!.frameHeight*5);
        files.add(file);
      }
    }
  }
  expect(files.size).toBe(20);
});
it("uses the actual windup tick, movement, hit and death clocks",()=>{
  const u={id:0,hp:12,attackStarted:1,hitUntil:0,stats:{windup:.21,interval:1,radius:4}} as BattleUnitView;
  expect(pose(u,1.2,.05)[1]).toBeLessThan(5);
  expect(pose(u,1.25,.05)).toEqual(["attack",5]);
  expect(pose({...u,moving:true},2,.05)[0]).toBe("walk");
  expect(pose({...u,hitUntil:2.1},2,.05)[0]).toBe("hit");
  expect(pose({...u,hp:0,deathAt:2},4,.05)).toEqual(["death",11]);
});
it("keeps the procedural path available on failed loads",async()=>{
  const atlas=new SpriteAtlas(trialVisuals("officer"),()=>{throw Error("offline")},()=>{});
  expect((await atlas.loadAll()).failed).toBe(10);
  expect(atlas.getSprite("swordsman",0,"player")).toBeNull();
});

it("levels each spear before contact and holds its full reach for two frames",async()=>{
  const {thrustKey}=await import("../src/idlearmy/trial/thrust");
  for(const mounted of [false,true]){
    const key=(i:number)=>thrustKey(mounted,i);
    expect(Math.abs(key(3).angle)).toBeLessThan(.06);
    expect(key(5).tip-key(3).tip).toBeGreaterThan(mounted?14:10);
    expect(key(5)).toEqual(key(6));
    expect(key(5).tip).toBeLessThan(mounted?104:88);
    expect(key(8).tip).toBeLessThan(key(5).tip);
    expect(key(11)).toEqual(key(0));
  }
});
