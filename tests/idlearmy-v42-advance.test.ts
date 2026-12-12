import { it, expect } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { archerScenario } from "../src/idlearmy/data/c2-scenarios";
import { coordinatedArchers } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { motion, over, sample } from "./fixtures/arms-motion";

it.each(["R1","R2","R3","R5"] as const)("keeps ranks until contact and continues firing: %s",key=>{
  for (const latest of [false,true]) {
    const scene=archerScenario(key,key==="R3");
    const s=new ScenarioBattle(latest?withBattleRules(scene,coordinatedArchers):scene), b=s.battle;
    const bows=b.store.units.filter(u=>u.kind==="archer"), rows=bows.map(motion);
    const width=(k:"x"|"y")=>Math.max(...bows.map(u=>u[k]))-Math.min(...bows.map(u=>u[k]));
    let w=width("x"),d=width("y"),first=0,retreat=0,inverted=0;
    const fired=new Map<number,number>(), escaped=new Set<number>(), waves=new Set<number>();
    b.events.subscribe(e=>{
      if(e.sourceId===null || b.store.get(e.sourceId)?.kind!=="archer")return;
      if(e.type==="projectileLaunched"&&!fired.has(e.sourceId))fired.set(e.sourceId,b.tick);
      if(e.type==="attackHit"&&e.amount>0) waves.add(b.store.get(e.targetId!)!.squad);
    });
    while(b.acceptsCommands&&b.tick<1200){
      s.advance();
      if(!first&&bows.some(u=>u.attackAt>=0))first=b.tick;
      if(!first) {
        w=Math.max(w,width("x")); d=Math.max(d,width("y"));
        for(const [i,u] of bows.entries()) {
          if(Math.abs(u.x-rows[i].origin[0])>u.stats.radius*2)escaped.add(u.id);
          if(bows.some((v,j)=>rows[j].origin[1]<rows[i].origin[1]&&v.y>u.y)) inverted++;
        }
      }
      bows.forEach((u,i)=>{if(u.hp>0){sample(b,u,rows[i]); if(u.ranged?.mode==="retreating")retreat++;}});
    }
    console.info("RANKS",JSON.stringify({key,latest,w,d,first,escaped:[...escaped],inverted,retreat,
      fired:[...fired],waves:[...waves],idleOver:over(rows),rows}));
    if(latest){
      expect(retreat+inverted+escaped.size).toBe(0);
      expect(fired.size).toBe(bows.length);
      expect(Math.max(...rows.map(t=>t.longest))).toBeLessThan(21);
      if(key==="R5")expect(waves.size).toBe(2);
    }
    s.dispose();
  }
},20000);
