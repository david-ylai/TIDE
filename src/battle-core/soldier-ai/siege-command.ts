import { soldierTickRate } from "./ai-config";
import { checkTick, type Regiment } from "./siege-config";

export type Progress = "damage" | "approach" | "building" | "climbing" | "loading" | "flight" |
  "capturing" | "opening";
const remedies = ["normal","refreshTargets","reroute","loosenRanks","reassign","checkStalemate"] as const;
export class SiegeRecovery {
  private last?: number;
  private tick?: number;
  private stage = 0;

  // Record actual progress, not an order, a repeating animation or lateral oscillation.
  update(tick: number, progress: readonly Progress[]) {
    checkTick(tick,this.tick);
    this.tick = tick;
    if (this.last === undefined || progress.length) this.last = tick;
    const idle = tick-this.last;
    const stage = Math.min(remedies.length-1,Math.floor(idle/(2*soldierTickRate)));
    const changed = stage !== this.stage;
    this.stage = stage;
    return {
      idle, stage:remedies[stage], changed, refreshTargets:stage>=1, reroute:stage>=2,
      loosenRanks:stage>=3, reassign:stage>=4, checkStalemate:stage>=5
    };
  }
}

export type Mission = "assault" | "enter" | "cover" | "defend" | "protect" | "pursue" | "flank";
export interface Opportunity {
  mission: Mission;
  objective: string;
  // Same objective uses the same capacity across formations, counted in soldiers.
  capacity: number;
  travelTicks: number;
  pressure: number;
  losses: number;
  progress: number;
  visible: boolean;
  pinned?: boolean;
  engine?: number;
  node?: string;
}
export interface Force {
  regiment: Regiment;
  defender: boolean;
  role: "shield" | "sword" | "pike" | "cavalry" | "archer" | "engine";
  strength: number;
  engaged: boolean;
  // Only reachable options. No hidden enemy intent.
  options: readonly Opportunity[];
}
export interface Task {
  action: Mission | "reserve" | "hold" | "continue" | "field" | "search" | "bombard";
  objective?: string;
  node?: string;
}

export interface CommandFacts {
  gateOpen: boolean;
  breaches: ReadonlySet<string>;
  help: ReadonlySet<number>;
  sortie: boolean;
  reassign: boolean;
  inside: boolean;
}

const idOf = (v:Regiment) => typeof v + ":" + String(v);
const cmp = (a:string,b:string) => a<b ? -1 : a>b ? 1 : 0;
export class SiegeCommand {
  private previous = new Map<Regiment,Task>();

  assign(forces: readonly Force[], facts: CommandFacts) {
    const tasks = new Map<Regiment,Task>();
    const assigned = new Map<string,number>();
    const tagged = (f:Force,o:Opportunity) => JSON.stringify([f.defender,o.mission,o.objective]);
    const entry = facts.gateOpen || facts.breaches.size>0;
    const options = (f:Force) => f.options.filter(o=>{
      if (!(o.capacity>0) || !o.visible || !Number.isFinite(o.travelTicks)) return false;
      if (o.mission==="protect") return !f.defender && o.engine!==undefined && facts.help.has(o.engine);
      if (o.mission==="defend") return f.defender;
      if (o.mission==="assault") return !f.defender && f.role!=="archer" && f.role!=="cavalry";
      if (o.mission==="enter") return !f.defender && entry;
      if (o.mission==="flank") return entry && o.pinned;
      if (o.mission==="cover") return f.role==="archer";
      return entry || facts.inside;
    });
    const mobile = forces.filter(f=>f.strength>0);
    const nearest = (f:Force) => Math.min(Infinity,...options(f).filter(o=>o.mission==="protect").map(o=>o.travelTicks));
    const order = mobile.map(f=>({f,near:nearest(f)})).sort((a,b)=>
      Number(b.f.engaged)-Number(a.f.engaged) || a.near-b.near ||
      Number(b.f.role==="cavalry")-Number(a.f.role==="cavalry") ||
      cmp(idOf(a.f.regiment),idOf(b.f.regiment)));
    for (const {f} of order) {
      if (tasks.has(f.regiment)) throw new Error("Regiment keys must be unique across both armies");
      const last = this.previous.get(f.regiment);
      const choose = ():Task => {
        if (f.engaged) return {action:"continue"};
        if (f.role==="engine") return {action:"bombard"};
        if (facts.sortie) return {action:"field"};
        const ranked = options(f).flatMap(o=>{
          const load = assigned.get(tagged(f,o)) ?? 0;
          if (load>=o.capacity) return [];
          // A formation stays together. Additional groups seek another objective when full.
          const benefit = o.pressure + o.progress - o.losses - o.travelTicks/soldierTickRate -
            4*load/o.capacity + Number(!facts.reassign && last?.objective===o.objective) +
            (o.mission==="protect" ? 10 : 0);
          return [{o,benefit}];
        }).sort((a,b)=>b.benefit-a.benefit || cmp(a.o.objective,b.o.objective));
        const pick=ranked[0]?.o;
        if (!pick) {
          if (f.defender) return {action:"reserve"};
          return {action:entry || facts.inside ? "search" : "hold"};
        }
        const key = tagged(f,pick);
        assigned.set(key,(assigned.get(key)??0)+f.strength);
        return {action:pick.mission,objective:pick.objective,node:pick.node};
      };
      tasks.set(f.regiment,choose());
    }
    this.previous=tasks;
    return tasks;
  }
}
