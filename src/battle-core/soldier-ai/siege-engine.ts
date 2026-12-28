import type { Point } from "../domain";
import { soldierTickRate } from "./ai-config";
import { checkTick } from "./siege-config";

export const collapseTicks = Math.round(.8 * soldierTickRate);

export interface Structure extends Point {
  id: string;
  kind: "gate" | "wall";
  maxHp: number;
  // Higher values mean a more useful entry, supplied by the map.
  value: number;
}
export interface Engine extends Point {
  id: number;
  kind: "catapult" | "ballista";
  hp: number;
  damage: number;
  minRange: number;
  range: number;
  reloadTicks: number;
  flightTicks: number;
  radius: number;
  threatened?: boolean;
  // Legal fallback supplied by terrain, preferring exterior firing positions.
  advance?: { point: Point; inside: boolean; fits: boolean; blocksEntry: boolean };
}
export interface Body extends Point {
  id: number;
  defender: boolean;
  hp: number;
  vx: number;
  vy: number;
  radius: number;
}

interface Shot {
  engine: number;
  due: number;
  aim: Point;
  damage: number;
  splash: number;
  structure?: string;
  soldier?: number;
}

export function damageStage(hp: number, max: number) {
  return hp <= 0 ? "destroyed" : hp*4 <= max ? "critical" :
    hp*2 <= max ? "heavy" : hp*4 <= max*3 ? "light" : "intact";
}
const dist = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
const byName = (a: string,b: string) => a < b ? -1 : a > b ? 1 : 0;

export class SiegeEngines {
  private readonly objects = new Map<string, Structure & { hp: number }>();
  private readonly falls = new Map<string,number>();
  private readonly readyAt = new Map<number,number>();
  private flying: Shot[] = [];
  private tick?: number;
  private fired?: number;
  private gateOpen = false;
  private destroyed = false;

  constructor(objects: readonly Structure[]) {
    let gates = 0;
    for (const s of objects) {
      if (!s.id || this.objects.has(s.id) || !(s.maxHp > 0) ||
          !Number.isFinite(s.maxHp) || (s.kind === "gate" && ++gates > 1))
        throw new Error("Invalid siege objective");
      this.objects.set(s.id,{...s,hp:s.maxHp});
    }
  }

  status(id: string) {
    const s = this.objects.get(id);
    if (!s) return;
    let hp = s.hp;
    let predictedBreak: number | undefined;
    for (const shot of this.flying.filter(p => p.structure === id).sort((a,b) => a.due-b.due)) {
      hp -= shot.damage;
      if (hp <= 0) { predictedBreak = shot.due; break; }
    }
    return {hp:s.hp,stage:damageStage(s.hp,s.maxHp),predictedBreak,passableAt:this.falls.get(id)};
  }

  // Phase one. Apply all returning shots against a single snapshot, never against friendlies.
  impacts(tick: number, bodies: readonly Body[]) {
    checkTick(tick,this.tick);
    this.tick = tick;
    const damage = new Map<number,number>();
    const newlyBroken = new Set<string>();
    const newlyPassable = new Set<string>();
    let structureDamage = 0;
    const wasDestroyed = this.destroyed;
    for (const shot of this.flying) {
      if (shot.due !== tick) continue;
      if (shot.structure !== undefined) {
        const s = this.objects.get(shot.structure)!;
        if (s.hp <= 0 || (this.gateOpen && s.kind === "gate")) continue;
        structureDamage += Math.min(s.hp,shot.damage);
        s.hp = Math.max(0,s.hp-shot.damage);
        if (s.hp === 0) {
          if (s.kind === "gate") this.destroyed = true;
          else {
            this.falls.set(s.id,tick + collapseTicks);
            newlyBroken.add(s.id);
          }
        }
        // Structure damage never generates a second hit on surrounding troops.
        continue;
      }
      for (const b of bodies) {
        if (!b.defender || b.hp <= 0) continue;
        const d = dist(shot.aim,b);
        const factor = shot.splash > 0 ? Math.max(0,1-d/shot.splash) :
          Number(b.id === shot.soldier && d <= b.radius);
        if (factor > 0) damage.set(b.id,(damage.get(b.id) ?? 0) + shot.damage*factor);
      }
    }
    this.flying = this.flying.filter(s => s.due > tick);
    const breaches = new Set<string>();
    for (const [id,at] of this.falls) {
      if (at <= tick) breaches.add(id);
      if (at === tick) newlyPassable.add(id);
    }
    return { damage, structureDamage, inFlight:this.flying.length>0, collapsed:new Set(this.falls.keys()), breaches, newlyBroken, newlyPassable,
      gateDestroyed:this.destroyed, gateBrokenNow:!wasDestroyed && this.destroyed,
      collapsing:breaches.size < this.falls.size };
  }

  // Phase two. Call after gate and casualty resolution. No interrupt on melee contact.
  fire(gateOpen: boolean, engines: readonly Engine[], bodies: readonly Body[],
    clear: (e: Engine, aim: Point) => boolean) {
    const tick = this.tick;
    if (tick === undefined || this.fired === tick) throw new Error("Resolve impacts before firing");
    if (new Set(engines.map(e=>e.id)).size !== engines.length) throw new Error("Duplicate engine");
    this.fired = tick;
    this.gateOpen ||= gateOpen || this.destroyed;
    const reserved = new Map<string | number,number>();
    const reserve = (s: Shot) => {
      const key = s.structure ?? s.soldier!;
      reserved.set(key,(reserved.get(key) ?? 0)+s.damage);
    };
    for (const shot of this.flying) reserve(shot);
    const hpLeft = (id: string | number,hp: number) => hp - (reserved.get(id) ?? 0);
    const priority = (s: Structure) => s.kind === "gate" ? 1 : 0;
    const targets = [...this.objects.values()].filter(s => s.hp > 0 && !(s.kind === "gate" && this.gateOpen));
    const shots: Shot[] = [];
    const help = new Set<number>();
    const advance = new Map<number,Point>();
    for (const e of [...engines].sort((a,b)=>a.id-b.id)) {
      if (e.hp <= 0) continue;
      if (e.threatened) help.add(e.id);
      if ((this.readyAt.get(e.id) ?? 0) > tick) continue;
      if (!Number.isSafeInteger(e.flightTicks) || e.flightTicks < 1 ||
          !Number.isSafeInteger(e.reloadTicks) || e.reloadTicks < 1 ||
          !(e.damage > 0) || (e.kind === "catapult" && !(e.radius > 0)))
        throw new Error("Invalid siege weapon");
      const legal = (p: Point) => dist(e,p) >= e.minRange && dist(e,p) <= e.range && clear(e,p);
      const base = {engine:e.id,due:tick+e.flightTicks,damage:e.damage};
      let shot: Shot | undefined;
      if (targets.length) {
        const options = targets.filter(s => legal(s) && hpLeft(s.id,s.hp)>0);
        const target = options.sort((a,b) => priority(b)-priority(a) || b.value-a.value ||
          hpLeft(a.id,a.hp)-hpLeft(b.id,b.hp) || dist(e,a)-dist(e,b) || byName(a.id,b.id))[0];
        if (target) shot = {...base,aim:{x:target.x,y:target.y},splash:0,structure:target.id};
      } else {
        const dt = e.flightTicks / soldierTickRate;
        const options = bodies.filter(b => b.defender && b.hp > 0 && hpLeft(b.id,b.hp)>0)
          .map(b => ({id:b.id,aim:{x:b.x+b.vx*dt,y:b.y+b.vy*dt}})).filter(t=>legal(t.aim));
        const target = options.sort((a,b) => dist(e,a.aim)-dist(e,b.aim) || a.id-b.id)[0];
        if (target) shot = {...base,aim:target.aim,soldier:target.id,
          splash:e.kind === "catapult" ? e.radius : 0};
      }
      if (!shot) {
        const move = e.advance;
        if (move?.fits && !move.blocksEntry && !e.threatened && (!move.inside || this.gateOpen || this.hasBreach(tick)) &&
            !(targets.length && targets.every(s => hpLeft(s.id,s.hp)<=0)))
          advance.set(e.id,move.point);
        continue;
      }
      reserve(shot);
      shots.push(shot);
      this.flying.push({...shot,aim:{...shot.aim}});
      this.readyAt.set(e.id,tick+e.reloadTicks);
    }
    return {shots,help,advance};
  }

  private hasBreach(tick:number) {
    for (const at of this.falls.values()) if (at <= tick) return true;
    return false;
  }
}
