import type { BattleRules } from "../rules";
import type { Body } from "./siege-engine";
import { SiegeFront, type FrontFrame } from "./siege-front";
import { SiegeCity, type CityMap, type CityActor, type StreetState } from "./siege-city";
import { SiegeCommand, SiegeRecovery, type Force, type Progress } from "./siege-command";
import { resolveSiege, type SiegeResult } from "./siege-resolution";
import { siegeRules } from "./siege-config";

export type ImpactBatch = ReturnType<SiegeFront["impacts"]>;
export interface SiegeSnapshot extends Omit<FrontFrame,"tick"> {
  // All living defenders, including those not visible to targeting.
  defendersAlive: ReadonlySet<number>;
  progress: readonly Progress[];
  forces: readonly Force[];
  streets: Pick<StreetState,"free" | "blocked">;
  cityActors: readonly CityActor[];
  // Whether an attacking formation is already fighting inside the city.
  inside: boolean;
  // Optional full-map reachability check when the ordinary local evaluation has stalled.
  reassess?: () => Pick<FrontFrame,"combatPossible" | "breakthroughPossible">;
}

// Each instance represents one standard siege. Map callbacks resolve all damage simultaneously.
export class SiegeAI {
  private readonly front: SiegeFront;
  private readonly city: SiegeCity;
  private readonly command = new SiegeCommand();
  private readonly recovery = new SiegeRecovery();
  private start?: number;
  private result?: SiegeResult;
  private opened = false;
  private noContact?: number;
  private audit = false;

  constructor(rules: BattleRules,map: CityMap,...args: ConstructorParameters<typeof SiegeFront>) {
    this.city = new SiegeCity(rules,map);
    this.front = new SiegeFront(...args);
  }

  reserve(...args: Parameters<SiegeFront["assault"]["reserve"]>) {
    if (!this.result) return this.front.assault.reserve(...args);
  }

  ladder(site:string) { return this.front.assault.status(site); }
  structure(id:string) { return this.front.weapons.status(id); }

  step(tick:number, before:readonly Body[], settle:(hits:ImpactBatch)=>SiegeSnapshot) {
    if (this.result) return {phase:"finished" as const,result:this.result};
    const hits = this.front.impacts(tick,before);
    this.start ??= tick;
    const f = settle(hits);
    const count = f.alive.size + f.engines.filter(e=>e.hp>0).length;
    this.result = resolveSiege(tick-this.start,count,f.defendersAlive.size);
    if (this.result) return {phase:"finished" as const,result:this.result};

    const progress = [...f.progress];
    if (hits.damage.size || hits.structureDamage) progress.push("damage");
    if (hits.inFlight) progress.push("flight");
    if (hits.collapsing || hits.newlyPassable.size) progress.push("opening");
    const attackers = new Set(f.alive);
    for (const e of f.engines) if (e.hp>0) attackers.add(e.id);
    const wall = f.wall.filter(a=>!a.defender || f.defendersAlive.has(a.id)).map(a=>({
      ...a,targets:a.targets.filter(t=>(a.defender ? attackers : f.defendersAlive).has(t.id))
    }));
    const check = this.audit && !progress.length && f.reassess ? f.reassess() : f;
    const combat = check.combatPossible || progress.length>0;
    const front = this.front.orders({...f,tick,wall,
      combatPossible:combat,breakthroughPossible:check.breakthroughPossible});
    if (front.fire.shots.length) progress.push("flight");
    if (front.climbing || front.landed.size) progress.push("climbing");
    if ([...front.builders.values()].some(ids=>ids.length>0)) progress.push("building");
    if (front.gate.open && !this.opened) progress.push("opening");
    this.opened = front.gate.open;
    const recovery = this.recovery.update(tick,progress);
    this.audit = recovery.checkStalemate;
    const passable = new Set(f.passages.filter(p=>!p.gate && !p.blocked && p.width>0 &&
      hits.breaches.has(p.id)).map(p=>p.id));
    // Once a route exists, stranded wall archers still need a descent order if neither
    // side can attack. The gate's original reason remains latched.
    if ((front.gate.open || passable.size) && !combat && !progress.length)
      this.noContact ??= tick;
    else this.noContact = undefined;
    const stranded = this.noContact !== undefined && tick-this.noContact>=siegeRules.sortieTicks;
    if (front.gate.sortie || stranded) {
      for (const a of wall) {
        if (!a.defender || !a.stairs || !a.section || hits.collapsed.has(a.section)) continue;
        const action = front.wall.get(a.id)?.action;
        if (action !== "shoot" && action !== "melee")
          front.wall.set(a.id,{action:"descend",stairs:a.stairs});
      }
    }
    const tasks = this.command.assign(f.forces,{
      gateOpen:front.gate.open,breaches:passable,help:front.fire.help,
      sortie:front.gate.sortie,reassign:recovery.reassign,inside:f.inside
    });
    const cityActors: CityActor[] = [];
    // The spatial index can share one immutable candidate list among many soldiers.
    // Keep both armies separate, and never carry stale targets across simulation steps.
    type Foes = CityActor["foes"];
    const lists = [new Map<Foes,Foes>(),new Map<Foes,Foes>()];
    const last: (Foes|undefined)[] = [];
    const same = (a:Foes,b:Foes) => {
      if (a.length!==b.length) return false;
      for (let i=0;i<a.length;i++) if (a[i].id!==b[i].id || a[i].node!==b[i].node) return false;
      return true;
    };
    for (const u of f.cityActors) {
      const alive = u.defender ? f.defendersAlive : f.alive;
      if (!alive.has(u.id) || front.busy.has(u.id) || front.landed.has(u.id) ||
          f.paused.has(u.id) || f.onWall.has(u.id)) continue;
      const action = front.wall.get(u.id)?.action;
      if (action && action !== "ground" && action !== "seekLadder") continue;
      const route = front.routes.get(u.id);
      if (route && route.action !== "retask") continue;
      const enemies = u.defender ? attackers : f.defendersAlive;
      const side = Number(u.defender);
      const seen = lists[side];
      let foes = seen.get(u.foes);
      if (!foes) {
        // Some adapters copy an entire team list per actor. Reuse only after exact comparison.
        const prior = last[side];
        if (prior && same(prior,u.foes)) foes=seen.get(prior);
        foes ??= u.foes.filter(v=>enemies.has(v.id));
        last[side]=u.foes;
        seen.set(u.foes,foes);
      }
      const task = tasks.get(u.regiment);
      const anchor = task?.action==="hold" || task?.action==="reserve";
      const goal = anchor ? u.node : task?.node ?? (recovery.reassign || front.gate.sortie ? undefined : u.goal);
      cityActors.push({...u,foes,goal,stuck:u.stuck || (recovery.reroute && !!u.avoidLink),
        engaged:recovery.refreshTargets && !foes.some(v=>v.id===u.engaged) ? undefined : u.engaged});
      front.wall.delete(u.id);
      front.routes.delete(u.id);
    }
    const city = this.city.plan(cityActors,{...f.streets,open:front.gate.open,
      controlled:front.gate.controlled,loosenRanks:recovery.loosenRanks,breaches:passable,collapsed:hits.collapsed});
    return {phase:"active" as const,front,city,tasks,recovery,stranded};
  }
}
