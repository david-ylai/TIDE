import type { ArmyBattle } from "./army-battle";
import type { BattleOutcome } from "./contracts";
import type { BattleSoldier } from "./formation";
import { soldierTickRate } from "../../battle-core/soldier-ai/ai-config";
import { SiegeAI, type ImpactBatch, type SiegeSnapshot } from "../../battle-core/soldier-ai/siege-ai";
import type { Body, Structure } from "../../battle-core/soldier-ai/siege-engine";
import type { CastleSize, WallSection } from "../../battle-core/soldier-ai/siege-config";
import type { CityMap } from "../../battle-core/soldier-ai/siege-city";
import type { LadderSite } from "../../battle-core/soldier-ai/siege-ladder";

export { advanceStreet } from "../../battle-core/soldier-ai/siege-city";
export { coveredDamage } from "../../battle-core/soldier-ai/siege-wall";
export { formationOffsets } from "../../battle-core/soldier-ai/siege-routing";
export { siegeLimitTicks } from "../../battle-core/soldier-ai/siege-resolution";

export interface SiegeScene {
  attackerArmyId: string;
  size: CastleSize;
  city: CityMap;
  sections: readonly WallSection[];
  sites: readonly LadderSite[];
  objectives: readonly Structure[];
}

export type SiegeOrders = Extract<ReturnType<SiegeAI["step"]>,{phase:"active"}>;
export type SiegeObservation = Omit<SiegeSnapshot,"alive" | "defendersAlive" | "bodies">;
export interface SiegeHost {
  // Apply this batch AND the ordinary hits already computed for this tick exactly once.
  commit(hits:ImpactBatch): void;
  observe(): SiegeObservation;
  orders(frame:SiegeOrders): void;
  finish(outcome:BattleOutcome): void;
}

type Deployment = Pick<ArmyBattle,"armies" | "configuration" | "hz" | "powers">;

// Explicit opt-in for a single siege. Never run the ordinary field settlement alongside this.
export class SiegeSession {
  private readonly ai: SiegeAI;
  private readonly attackers: BattleSoldier[];
  private readonly defenders: BattleSoldier[];
  private readonly defenderArmyId: string;
  private readonly attackerArmyId: string;
  private readonly ids = new Set<number>();
  private result?: BattleOutcome;
  private next = 0;
  private advancing = false;
  private failed = false;

  constructor(private readonly deployment: Deployment, scene: SiegeScene) {
    if (deployment.hz !== soldierTickRate) throw new Error("Siege requires the core fixed tick rate");
    const attacking = deployment.armies.find(a=>a.id===scene.attackerArmyId);
    const defending = deployment.armies.find(a=>a.id!==scene.attackerArmyId);
    if (!attacking || !defending) throw new Error("Unknown siege army");
    this.attackerArmyId = attacking.id;
    this.defenderArmyId = defending.id;
    this.attackers = attacking.formations.flatMap(f=>f.units);
    this.defenders = defending.formations.flatMap(f=>f.units);
    for (const u of [...this.attackers,...this.defenders]) {
      if (this.ids.has(u.id) || u.hp<=0) throw new Error("Expected a fresh, unique deployment");
      this.ids.add(u.id);
    }
    // Capture identity only. Keep HP and position authoritative in SoldierStore.
    const roster = this.attackers.map(({id,kind,regimentId,squad,role})=>({id,kind,regimentId,squad,role}));
    this.ai = new SiegeAI(deployment.configuration.rules,scene.city,scene.size,this.defenders.length,
      scene.sections,roster,scene.sites,scene.objectives);
  }

  reserve(...args: Parameters<SiegeAI["reserve"]>) { return this.ai.reserve(...args); }
  ladder(id:string) { return this.ai.ladder(id); }
  structure(id:string) { return this.ai.structure(id); }

  private bodies(tick:number):Body[] {
    const result:Body[]=[];
    const append = (units:BattleSoldier[],defender:boolean) => {
      for (const u of units) if (u.hp>0) result.push({
        id:u.id,defender,hp:u.hp,radius:u.stats.radius,x:u.x,y:u.y,
        vx:tick ? (u.x-u.prevX)*soldierTickRate : 0,
        vy:tick ? (u.y-u.prevY)*soldierTickRate : 0
      });
    };
    append(this.attackers,false);
    append(this.defenders,true);
    return result;
  }

  // Start at zero before the first movement step. The caller owns the simulation clock.
  step(tick:number,host:SiegeHost): BattleOutcome | null {
    if (this.failed) throw new Error("Discard failed siege session");
    if (this.result) return this.result;
    if (this.advancing || tick!==this.next) throw new Error("Expected one siege step at tick " + this.next);
    this.advancing=true;
    try {
      const frame=this.ai.step(tick,this.bodies(tick),hits=>{
        host.commit(hits);
        const observation=host.observe();
        for (const e of observation.engines) {
          if (this.ids.has(e.id)) throw new Error("Engine ID collides with deployed soldier");
        }
        const bodies=this.bodies(tick);
        const alive=new Set<number>(), defendersAlive=new Set<number>();
        for (const b of bodies) (b.defender ? defendersAlive : alive).add(b.id);
        return {...observation,bodies,alive,defendersAlive};
      });
      this.next++;
      if (frame.phase==="active") {
        host.orders(frame);
        return null;
      }
      const {reason,winner,elapsedTicks}=frame.result;
      const [first,second]=this.deployment.powers;
      this.result=Object.freeze({
        reason,resolution:"winner",winnerArmyId:winner==="attacker" ? this.attackerArmyId : this.defenderArmyId,
        remainingPower:Object.freeze([first,second] as const),seconds:elapsedTicks/soldierTickRate
      });
      host.finish(this.result);
      return this.result;
    } catch (e) {
      // The damage callback may already have mutated the store. Replaying is unsafe.
      this.failed=true;
      throw e;
    } finally {
      this.advancing=false;
    }
  }
}
